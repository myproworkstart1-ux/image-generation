import React, { useState, useCallback } from 'react';
import { generateImages, editImage } from '../services/geminiService';
import { GenerateIcon, BatchIcon, PinIcon, DownloadIcon, EditIcon, RetryIcon, ErrorIcon } from './common/Icons';
import JSZip from 'jszip';

const aspectRatios = ["1:1", "16:9", "9:16", "4:3", "3:4"];
const BATCH_LIMIT = 50;

type GenerationStatus = 'pending' | 'success' | 'failed';

type GenerationResult = {
    prompt: string;
    src?: string;
    error?: string;
    status: GenerationStatus;
    isReference?: boolean;
};


const dataUrlToGenerativePart = (dataUrl: string): { mimeType: string; data: string } => {
    const [header, data] = dataUrl.split(',');
    const mimeType = header.match(/:(.*?);/)?.[1] || 'image/jpeg';
    return { mimeType, data };
};

const ImagePlaceholder: React.FC = () => (
    <div className="aspect-square bg-base-200 rounded-lg animate-pulse overflow-hidden">
         <div className="w-full h-full bg-gradient-to-r from-transparent via-base-300/50 to-transparent bg-[length:200%_100%] animate-shimmer"></div>
    </div>
);

const FailedImagePlaceholder: React.FC<{ result: GenerationResult; onRetry: () => void; onEdit: () => void; }> = ({ result, onRetry, onEdit }) => (
    <div className="aspect-square bg-base-300/50 rounded-lg flex flex-col items-center justify-center text-center p-3 border-2 border-dashed border-red-500/50">
        <ErrorIcon className="w-8 h-8 text-red-400 mb-2"/>
        <p className="text-sm font-semibold text-white line-clamp-2" title={result.prompt}>{result.prompt}</p>
        <p className="text-xs text-red-400 mt-1 mb-3 line-clamp-3">{result.error}</p>
        <div className="flex gap-2">
             <button onClick={onRetry} className="flex items-center gap-1.5 text-xs bg-base-200 hover:bg-base-100 text-white font-semibold py-1 px-2 rounded-md transition-colors">
                <RetryIcon className="w-3 h-3"/>
                Retry
             </button>
             <button onClick={onEdit} className="flex items-center gap-1.5 text-xs bg-base-200 hover:bg-base-100 text-white font-semibold py-1 px-2 rounded-md transition-colors">
                <EditIcon className="w-3 h-3"/>
                Edit
            </button>
        </div>
    </div>
);

const EditPromptModal: React.FC<{ isOpen: boolean; initialPrompt: string; onClose: () => void; onSave: (newPrompt: string) => void; }> = ({ isOpen, initialPrompt, onClose, onSave }) => {
    const [prompt, setPrompt] = useState(initialPrompt);

    React.useEffect(() => {
        setPrompt(initialPrompt);
    }, [initialPrompt]);

    if (!isOpen) return null;

    const handleSave = () => {
        onSave(prompt);
        onClose();
    };

    return (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center" onClick={onClose}>
            <div className="bg-base-200 rounded-lg shadow-xl p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
                <h3 className="text-lg font-bold text-white mb-4">Edit Prompt</h3>
                <textarea
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    rows={5}
                    className="w-full bg-base-300 border border-base-300 rounded-lg p-3 text-base-content focus:ring-2 focus:ring-brand-primary focus:border-brand-primary transition duration-200"
                />
                <div className="flex justify-end gap-3 mt-4">
                    <button onClick={onClose} className="bg-base-300 hover:bg-base-100 text-white font-bold py-2 px-4 rounded-lg transition-colors">Cancel</button>
                    <button onClick={handleSave} className="bg-brand-primary hover:bg-brand-secondary text-white font-bold py-2 px-4 rounded-lg transition-colors">Save & Retry</button>
                </div>
            </div>
        </div>
    );
};


export const ImageGenerator: React.FC = () => {
    const [prompt, setPrompt] = useState<string>('');
    const [basePrompt, setBasePrompt] = useState<string>('');
    const [numberOfImages, setNumberOfImages] = useState<number>(2);
    const [aspectRatio, setAspectRatio] = useState<string>('1:1');
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [isZipping, setIsZipping] = useState<boolean>(false);
    const [progress, setProgress] = useState({ current: 0, total: 0 });
    const [error, setError] = useState<string | null>(null);
    const [generatedImages, setGeneratedImages] = useState<GenerationResult[]>([]);
    const [editModalState, setEditModalState] = useState<{ isOpen: boolean; index: number; prompt: string }>({ isOpen: false, index: -1, prompt: '' });

    const updateImageResult = (index: number, newResult: Partial<GenerationResult>) => {
        setGeneratedImages(prev => prev.map((item, i) => i === index ? { ...item, ...newResult } : item));
    };

    const handleRetry = async (index: number, newPrompt?: string) => {
        const resultToRetry = generatedImages[index];
        const currentPrompt = newPrompt || resultToRetry.prompt;

        updateImageResult(index, { status: 'pending', error: undefined, prompt: currentPrompt });
        
        try {
            // Check if this is a scene for a consistent character
            const isConsistentCharacterScene = generatedImages.some(img => img.isReference) && !resultToRetry.isReference;

            if (isConsistentCharacterScene) {
                const refImage = generatedImages.find(img => img.isReference && img.src);
                if (!refImage || !refImage.src) throw new Error("Reference image not found.");
                const refImagePart = dataUrlToGenerativePart(refImage.src);
                const edited = await editImage(refImagePart.data, refImagePart.mimeType, currentPrompt);
                if (edited.image) {
                     updateImageResult(index, { status: 'success', src: edited.image });
                } else {
                    throw new Error("Model did not return an image.");
                }
            } else {
                 const images = await generateImages(currentPrompt, 1, aspectRatio);
                 updateImageResult(index, { status: 'success', src: images[0] });
            }
        } catch (e: any) {
             updateImageResult(index, { status: 'failed', error: e.message });
        }
    };
    
    const handleGenerate = useCallback(async () => {
        const mainPrompts = prompt.split('\n').map(p => p.trim()).filter(Boolean);
        const hasBasePrompt = basePrompt.trim().length > 0;
        
        if (mainPrompts.length === 0) {
            setError("Please enter at least one main prompt.");
            return;
        }

        if (mainPrompts.length > BATCH_LIMIT) {
             setError(`You can only process up to ${BATCH_LIMIT} prompts at a time.`);
             return;
        }

        setIsLoading(true);
        setError(null);
        setProgress({ current: 0, total: 0 });

        try {
            if (hasBasePrompt) {
                // Consistent Character / Style Workflow
                setProgress({ current: 0, total: mainPrompts.length + 1 });
                const refResult: GenerationResult = { prompt: basePrompt, status: 'pending', isReference: true };
                const sceneResults: GenerationResult[] = mainPrompts.map(p => ({ prompt: p, status: 'pending' }));
                setGeneratedImages([refResult, ...sceneResults]);

                try {
                    const refImageSrc = (await generateImages(basePrompt, 1, aspectRatio))[0];
                    updateImageResult(0, { status: 'success', src: refImageSrc });
                } catch(e: any) {
                    updateImageResult(0, { status: 'failed', error: e.message });
                    throw new Error("Failed to generate the initial reference image. Cannot proceed.");
                }

                setProgress(p => ({ ...p, current: 1 }));

                const refImagePart = dataUrlToGenerativePart(generatedImages[0].src!);
                for (let i = 0; i < mainPrompts.length; i++) {
                    const currentPrompt = mainPrompts[i];
                    const resultIndex = i + 1;
                     try {
                        const result = await editImage(refImagePart.data, refImagePart.mimeType, currentPrompt);
                        if (result.image) {
                            updateImageResult(resultIndex, { status: 'success', src: result.image });
                        } else {
                           throw new Error("Model did not return an image.");
                        }
                    } catch (e: any) {
                        updateImageResult(resultIndex, { status: 'failed', error: e.message });
                        console.error(`Failed to generate consistent image for prompt: "${currentPrompt}"`, e);
                    }
                    setProgress(p => ({ ...p, current: p.current + 1 }));
                }

            } else {
                // Standard Generation Workflow
                if (mainPrompts.length > 1) {
                    // Batch Mode
                    setProgress({ current: 0, total: mainPrompts.length });
                    const initialResults: GenerationResult[] = mainPrompts.map(p => ({ prompt: p, status: 'pending' }));
                    setGeneratedImages(initialResults);

                    for (let i = 0; i < mainPrompts.length; i++) {
                        const currentPrompt = mainPrompts[i];
                        try {
                            const images = await generateImages(currentPrompt, 1, aspectRatio);
                            updateImageResult(i, { status: 'success', src: images[0] });
                        } catch (e: any) {
                            updateImageResult(i, { status: 'failed', error: e.message });
                            console.error(`Failed to generate image for prompt: "${currentPrompt}"`, e);
                        }
                        setProgress(p => ({ ...p, current: i + 1 }));
                    }
                } else {
                    // Single Prompt Mode
                    const initialResults: GenerationResult[] = Array.from({ length: numberOfImages }, () => ({ prompt: mainPrompts[0], status: 'pending' }));
                    setGeneratedImages(initialResults);

                    const images = await generateImages(mainPrompts[0], numberOfImages, aspectRatio);
                    const results: GenerationResult[] = images.map(src => ({ prompt: mainPrompts[0], src, status: 'success' }));
                    setGeneratedImages(results);
                }
            }
        } catch (e: any) {
            setError(e.message || "An unknown error occurred.");
        } finally {
            setIsLoading(false);
        }
    }, [prompt, basePrompt, numberOfImages, aspectRatio]);

    const handleDownloadAll = async () => {
        const successfulImages = generatedImages.filter(img => img.status === 'success' && img.src);
        if (successfulImages.length === 0) return;
        
        setIsZipping(true);
        try {
            const zip = new JSZip();
            const imagePromises = successfulImages.map(async (image) => {
                const response = await fetch(image.src!);
                const blob = await response.blob();
                const safeFilename = image.prompt.replace(/[^a-z0-9]/gi, '_').slice(0, 50);
                const filename = image.isReference ? 'reference_image.jpeg' : `image_${safeFilename}.jpeg`;
                zip.file(filename, blob);
            });
    
            await Promise.all(imagePromises);
    
            const zipBlob = await zip.generateAsync({ type: 'blob' });
            const url = URL.createObjectURL(zipBlob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'ai-image-studio-batch.zip';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch(e) {
            setError("Failed to create ZIP file.");
            console.error(e);
        } finally {
            setIsZipping(false);
        }
    };
    
    const mainPrompts = prompt.split('\n').map(p => p.trim()).filter(Boolean);
    const hasBasePrompt = basePrompt.trim().length > 0;
    const isSinglePromptMode = !hasBasePrompt && mainPrompts.length <= 1;
    const isBatchMode = hasBasePrompt || mainPrompts.length > 1;

    const placeholdersCount = isSinglePromptMode ? numberOfImages : (progress.total > 0 ? progress.total : mainPrompts.length || 1);

    return (
        <div className="bg-base-200 p-6 md:p-8 rounded-2xl shadow-lg border border-base-300">
             <EditPromptModal
                isOpen={editModalState.isOpen}
                initialPrompt={editModalState.prompt}
                onClose={() => setEditModalState({ isOpen: false, index: -1, prompt: '' })}
                onSave={(newPrompt) => {
                    handleRetry(editModalState.index, newPrompt);
                }}
            />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-1 space-y-6">
                   <div>
                        <label htmlFor="base-prompt" className="block text-sm font-medium mb-2 text-white">Base Character / Style (Optional)</label>
                        <textarea
                            id="base-prompt"
                            rows={3}
                            value={basePrompt}
                            onChange={(e) => setBasePrompt(e.target.value)}
                            placeholder="e.g., A stoic space marine with a scarred face"
                            className="w-full bg-base-300 border border-base-300 rounded-lg p-3 text-base-content focus:ring-2 focus:ring-brand-primary focus:border-brand-primary transition duration-200"
                        />
                         <p className="text-xs text-base-content mt-2">
                           Define a consistent character or visual style to be applied to all main prompts below.
                        </p>
                   </div>
                   <div>
                        <label htmlFor="prompt" className="block text-sm font-medium mb-2 text-white">Main Prompt(s) <span className="text-base-content font-normal">(1 per line)</span></label>
                        <textarea
                            id="prompt"
                            rows={6}
                            value={prompt}
                            onChange={(e) => setPrompt(e.target.value)}
                            placeholder={"e.g., Walking in a neon-lit alley\ne.g., Piloting a spaceship"}
                            className="w-full bg-base-300 border border-base-300 rounded-lg p-3 text-base-content focus:ring-2 focus:ring-brand-primary focus:border-brand-primary transition duration-200"
                            disabled={isLoading}
                        />
                    </div>
                     {isSinglePromptMode && (
                        <div>
                            <label htmlFor="numberOfImages" className="block text-sm font-medium mb-2 text-white">Number of Images: <span className="font-bold text-brand-primary">{numberOfImages}</span></label>
                            <input
                                id="numberOfImages"
                                type="range"
                                min="1"
                                max="4"
                                value={numberOfImages}
                                onChange={(e) => setNumberOfImages(parseInt(e.target.value))}
                                className="w-full h-2 bg-base-300 rounded-lg appearance-none cursor-pointer accent-brand-primary"
                            />
                        </div>
                    )}
                    <div>
                        <label htmlFor="aspectRatio" className="block text-sm font-medium mb-2 text-white">Aspect Ratio</label>
                        <select
                            id="aspectRatio"
                            value={aspectRatio}
                            onChange={(e) => setAspectRatio(e.target.value)}
                            className="w-full bg-base-300 border border-base-300 rounded-lg p-3 text-base-content focus:ring-2 focus:ring-brand-primary focus:border-brand-primary transition duration-200"
                        >
                            {aspectRatios.map(ar => <option key={ar} value={ar}>{ar}</option>)}
                        </select>
                    </div>
                    <button
                        onClick={handleGenerate}
                        disabled={isLoading || mainPrompts.length === 0}
                        className="w-full flex items-center justify-center gap-2 bg-brand-primary hover:bg-brand-secondary text-white font-bold py-3 px-4 rounded-lg transition-transform duration-200 transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:scale-100"
                    >
                        {isBatchMode ? <BatchIcon /> : <GenerateIcon />}
                        {isLoading ? (progress.total > 0 ? `Generating ${progress.current}/${progress.total}...` : 'Generating...') : 'Generate'}
                    </button>
                    {error && <p className="text-red-400 text-sm mt-4">{error}</p>}
                </div>
                <div className="lg:col-span-2">
                     <div className="min-h-[40px] mb-4 flex justify-between items-center gap-4">
                        {isLoading && progress.total > 0 ? (
                            <div className="w-full">
                                <div className="flex justify-between items-center mb-1 text-sm font-medium">
                                    <span className="text-white">Generation Progress</span>
                                    <span className="text-base-content">{progress.current} / {progress.total}</span>
                                </div>
                                <div className="w-full bg-base-300 rounded-full h-2.5">
                                    <div className="bg-brand-primary h-2.5 rounded-full transition-all duration-300" style={{ width: `${(progress.current / progress.total) * 100}%` }}></div>
                                </div>
                            </div>
                        ) : <div />}
                        {generatedImages.length > 0 && !isLoading && (
                             <button
                                onClick={handleDownloadAll}
                                disabled={isZipping || generatedImages.filter(i => i.status === 'success').length === 0}
                                className="ml-auto flex items-center justify-center gap-2 bg-base-300 hover:bg-brand-secondary text-white font-bold py-2 px-4 rounded-lg transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                <DownloadIcon />
                                {isZipping ? 'Packaging...' : 'Download All (.zip)'}
                            </button>
                        )}
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                        {generatedImages.map((result, index) => {
                            if (result.status === 'pending') {
                                return <ImagePlaceholder key={index} />;
                            }
                            if (result.status === 'failed') {
                                return <FailedImagePlaceholder 
                                    key={index}
                                    result={result} 
                                    onRetry={() => handleRetry(index)} 
                                    onEdit={() => setEditModalState({ isOpen: true, index, prompt: result.prompt })}
                                />;
                            }
                            if (result.status === 'success' && result.src) {
                                return (
                                    <div key={index} className="group relative block overflow-hidden rounded-lg aspect-square">
                                        <img src={result.src} alt={result.prompt} className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105" />
                                        {result.isReference && (
                                            <div className="absolute top-2 left-2 flex items-center gap-1.5 bg-black/60 text-white rounded-full px-2 py-1 text-xs font-semibold backdrop-blur-sm">
                                                <PinIcon className="w-3 h-3"/>
                                                Reference
                                            </div>
                                        )}
                                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent flex flex-col justify-end p-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                            <p className="text-white text-xs font-mono line-clamp-3 mb-1">{result.prompt}</p>
                                            <a href={result.src} download={`generated-image-${index + 1}.jpeg`} className="text-white font-semibold text-right text-sm self-end">Download</a>
                                        </div>
                                    </div>
                                );
                            }
                            return null;
                        })}
                        {!isLoading && generatedImages.length === 0 && (
                             <div className="col-span-full flex flex-col items-center justify-center text-center bg-base-300/50 rounded-lg h-full min-h-[300px] p-8 border-2 border-dashed border-base-300">
                                <GenerateIcon className="w-16 h-16 text-base-300 mb-4" />
                                <h3 className="text-xl font-semibold text-white">Your creations will appear here</h3>
                                <p className="text-base-content mt-2">Enter a prompt and click "Generate" to see the magic happen.</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};