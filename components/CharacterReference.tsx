import React, { useState, useCallback, useRef } from 'react';
import { editImage, EditedContent } from '../services/geminiService';
import { UploadIcon, SparklesIcon, PinIcon, DownloadIcon, ErrorIcon, RetryIcon, EditIcon } from './common/Icons';
import JSZip from 'jszip';


type GenerationStatus = 'pending' | 'success' | 'failed';

type GeneratedImage = {
    prompt: string;
    src?: string;
    error?: string;
    status: GenerationStatus;
};

const fileToGenerativePart = async (file: File): Promise<{ mimeType: string; data: string }> => {
    const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve((reader.result as string).split(',')[1]);
        reader.onerror = (error) => reject(error);
    });
    return {
        mimeType: file.type,
        data: base64,
    };
};

const ImagePlaceholder: React.FC = () => (
    <div className="aspect-square bg-base-200 rounded-lg animate-pulse overflow-hidden">
         <div className="w-full h-full bg-gradient-to-r from-transparent via-base-300/50 to-transparent bg-[length:200%_100%] animate-shimmer"></div>
    </div>
);

const FailedImagePlaceholder: React.FC<{ result: GeneratedImage; onRetry: () => void; onEdit: () => void; }> = ({ result, onRetry, onEdit }) => (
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
                <h3 className="text-lg font-bold text-white mb-4">Edit Scene Prompt</h3>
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

export const CharacterReference: React.FC = () => {
    const [referenceImage, setReferenceImage] = useState<{ url: string; part: { mimeType: string; data: string; } } | null>(null);
    const [prompt, setPrompt] = useState<string>('');
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [isZipping, setIsZipping] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [generatedImages, setGeneratedImages] = useState<GeneratedImage[]>([]);
    const [progress, setProgress] = useState({ current: 0, total: 0 });
    const [editModalState, setEditModalState] = useState<{ isOpen: boolean; index: number; prompt: string }>({ isOpen: false, index: -1, prompt: '' });

    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            setError(null);
            setGeneratedImages([]);
            const part = await fileToGenerativePart(file);
            setReferenceImage({ url: URL.createObjectURL(file), part });
        }
    };
    
    const updateImageResult = (index: number, newResult: Partial<GeneratedImage>) => {
        setGeneratedImages(prev => prev.map((item, i) => i === index ? { ...item, ...newResult } : item));
    };

    const handleRetry = async (index: number, newPrompt?: string) => {
        if (!referenceImage) return;

        const resultToRetry = generatedImages[index];
        const currentPrompt = newPrompt || resultToRetry.prompt;

        updateImageResult(index, { status: 'pending', error: undefined, prompt: currentPrompt });
        
        try {
            const result = await editImage(referenceImage.part.data, referenceImage.part.mimeType, currentPrompt);
            if (result.image) {
                updateImageResult(index, { status: 'success', src: result.image });
            } else {
                throw new Error("Model did not return an image.");
            }
        } catch (e: any) {
             updateImageResult(index, { status: 'failed', error: e.message });
        }
    };


    const handleGenerate = useCallback(async () => {
        const prompts = prompt.split('\n').map(p => p.trim()).filter(Boolean);

        if (!referenceImage) {
            setError("Please upload a character image.");
            return;
        }
        if (prompts.length === 0) {
            setError("Please describe at least one new scene or action.");
            return;
        }

        setIsLoading(true);
        setError(null);
        setProgress({ current: 0, total: prompts.length });
        
        const initialResults: GeneratedImage[] = prompts.map(p => ({ prompt: p, status: 'pending' }));
        setGeneratedImages(initialResults);

        try {
            for (let i = 0; i < prompts.length; i++) {
                const currentPrompt = prompts[i];
                 try {
                    const result = await editImage(referenceImage.part.data, referenceImage.part.mimeType, currentPrompt);
                    if (result.image) {
                        updateImageResult(i, { status: 'success', src: result.image });
                    } else {
                        throw new Error("Model did not return an image.");
                    }
                } catch (e: any) {
                    updateImageResult(i, { status: 'failed', error: e.message });
                    console.error(`Failed to generate scene for prompt: "${currentPrompt}"`, e);
                }
                setProgress(p => ({ ...p, current: p.current + 1 }));
            }
        } catch (e: any) {
             setError(e.message || "An unknown error occurred during generation.");
        } finally {
            setIsLoading(false);
        }
    }, [referenceImage, prompt]);
    
    const handleDownloadAll = async () => {
        if (!referenceImage || generatedImages.length === 0) return;
        const successfulImages = generatedImages.filter(img => img.status === 'success' && img.src);
        if (successfulImages.length === 0) return;

        setIsZipping(true);
        try {
            const zip = new JSZip();
            
            // Add reference image
            const refResponse = await fetch(referenceImage.url);
            const refBlob = await refResponse.blob();
            zip.file('reference_character.jpeg', refBlob);

            // Add generated images
            const imagePromises = successfulImages.map(async (image, index) => {
                const response = await fetch(image.src!);
                const blob = await response.blob();
                const filename = `scene_${String(index + 1).padStart(3, '0')}.jpeg`;
                zip.file(filename, blob);
            });
    
            await Promise.all(imagePromises);
    
            const zipBlob = await zip.generateAsync({ type: 'blob' });
            const url = URL.createObjectURL(zipBlob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'ai-character-scenes.zip';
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

    const prompts = prompt.split('\n').map(p => p.trim()).filter(Boolean);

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
                {/* Controls */}
                <div className="lg:col-span-1 space-y-6">
                    <div>
                        <label className="block text-sm font-medium mb-2 text-white">1. Upload Character Image</label>
                        <div 
                            className="flex justify-center items-center w-full h-48 border-2 border-dashed border-base-300 rounded-lg cursor-pointer bg-base-100 hover:bg-base-300 transition"
                            onClick={() => fileInputRef.current?.click()}
                        >
                            {referenceImage ? (
                                <img src={referenceImage.url} alt="Character preview" className="max-h-full max-w-full rounded-md" />
                            ) : (
                                <div className="text-center">
                                    <UploadIcon className="mx-auto h-12 w-12 text-base-300" />
                                    <p className="mt-2 text-sm text-base-content">Click to upload a character's face</p>
                                </div>
                            )}
                        </div>
                        <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*" className="hidden" />
                    </div>
                    <div>
                        <label htmlFor="ref-prompt" className="block text-sm font-medium mb-2 text-white">2. Describe New Scenes <span className="text-base-content font-normal">(1 per line)</span></label>
                        <textarea
                            id="ref-prompt"
                            rows={6}
                            value={prompt}
                            onChange={(e) => setPrompt(e.target.value)}
                            placeholder={"e.g., Standing on a futuristic city rooftop\ne.g., Fighting a dragon in a medieval castle"}
                            className="w-full bg-base-300 border border-base-300 rounded-lg p-3 text-base-content focus:ring-2 focus:ring-brand-primary focus:border-brand-primary transition duration-200"
                            disabled={!referenceImage || isLoading}
                        />
                    </div>
                    <button
                        onClick={handleGenerate}
                        disabled={isLoading || !referenceImage || prompts.length === 0}
                        className="w-full flex items-center justify-center gap-2 bg-brand-primary hover:bg-brand-secondary text-white font-bold py-3 px-4 rounded-lg transition-transform duration-200 transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:scale-100"
                    >
                        <SparklesIcon />
                        {isLoading ? `Generating ${progress.current}/${progress.total}...` : 'Generate Scenes'}
                    </button>
                    {error && <p className="text-red-400 text-sm mt-4">{error}</p>}
                </div>

                {/* Image Display */}
                <div className="lg:col-span-2">
                    <div className="min-h-[40px] mb-4 flex justify-between items-center gap-4">
                        {isLoading ? (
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
                     <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                        {referenceImage && (
                             <div className="group relative block overflow-hidden rounded-lg aspect-square">
                                <img src={referenceImage.url} alt="Reference Character" className="w-full h-full object-cover" />
                                <div className="absolute top-2 left-2 flex items-center gap-1.5 bg-black/60 text-white rounded-full px-2 py-1 text-xs font-semibold backdrop-blur-sm">
                                    <PinIcon className="w-3 h-3"/>
                                    Reference
                                </div>
                            </div>
                        )}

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
                                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent flex flex-col justify-end p-2 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                                            <p className="text-white text-xs font-mono line-clamp-3 mb-1">{result.prompt}</p>
                                            <a href={result.src} download={`generated-scene-${index + 1}.jpeg`} className="text-white font-semibold text-right text-sm self-end">Download</a>
                                        </div>
                                    </div>
                                );
                            }
                            return null;
                        })}
                        
                        {!referenceImage && generatedImages.length === 0 && (
                             <div className="col-span-full flex flex-col items-center justify-center text-center bg-base-300/50 rounded-lg h-full min-h-[300px] p-8 border-2 border-dashed border-base-300">
                                <UploadIcon className="w-16 h-16 text-base-300 mb-4" />
                                <h3 className="text-xl font-semibold text-white">Upload a character</h3>
                                <p className="text-base-content mt-2">Your generated scenes will appear here after you upload a character and provide prompts.</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};