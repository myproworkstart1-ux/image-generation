import React, { useState, useCallback, useRef } from 'react';
import { editImage, EditedContent } from '../services/geminiService';
import { UploadIcon, EditIcon, SparklesIcon } from './common/Icons';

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

export const ImageEditor: React.FC = () => {
    const [originalImage, setOriginalImage] = useState<{ url: string; part: { mimeType: string; data: string; } } | null>(null);
    const [editPrompt, setEditPrompt] = useState<string>('');
    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [editedContent, setEditedContent] = useState<EditedContent | null>(null);

    const fileInputRef = useRef<HTMLInputElement>(null);

    const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (file) {
            setError(null);
            setEditedContent(null);
            const part = await fileToGenerativePart(file);
            setOriginalImage({ url: URL.createObjectURL(file), part });
        }
    };

    const handleEdit = useCallback(async () => {
        if (!originalImage) {
            setError("Please upload an image first.");
            return;
        }
        if (!editPrompt.trim()) {
            setError("Please enter an editing instruction.");
            return;
        }

        setIsLoading(true);
        setError(null);
        setEditedContent(null);

        try {
            const result = await editImage(originalImage.part.data, originalImage.part.mimeType, editPrompt);
            setEditedContent(result);
        } catch (e: any) {
            setError(e.message || "An unknown error occurred.");
        } finally {
            setIsLoading(false);
        }
    }, [originalImage, editPrompt]);

    return (
        <div className="bg-base-200 p-6 md:p-8 rounded-2xl shadow-lg border border-base-300">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Controls */}
                <div className="lg:col-span-1 space-y-6">
                    <div>
                        <label className="block text-sm font-medium mb-2 text-white">1. Upload Image</label>
                        <div 
                            className="flex justify-center items-center w-full h-48 border-2 border-dashed border-base-300 rounded-lg cursor-pointer bg-base-100 hover:bg-base-300 transition"
                            onClick={() => fileInputRef.current?.click()}
                        >
                            {originalImage ? (
                                <img src={originalImage.url} alt="Uploaded preview" className="max-h-full max-w-full rounded-md" />
                            ) : (
                                <div className="text-center">
                                    <UploadIcon className="mx-auto h-12 w-12 text-base-300" />
                                    <p className="mt-2 text-sm text-base-content">Click to upload</p>
                                </div>
                            )}
                        </div>
                        <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*" className="hidden" />
                    </div>
                    <div>
                        <label htmlFor="edit-prompt" className="block text-sm font-medium mb-2 text-white">2. Editing Instructions</label>
                        <textarea
                            id="edit-prompt"
                            rows={4}
                            value={editPrompt}
                            onChange={(e) => setEditPrompt(e.target.value)}
                            placeholder="e.g., Add a wizard hat on the cat"
                            className="w-full bg-base-300 border border-base-300 rounded-lg p-3 text-base-content focus:ring-2 focus:ring-brand-primary focus:border-brand-primary transition duration-200"
                            disabled={!originalImage}
                        />
                    </div>
                    <button
                        onClick={handleEdit}
                        disabled={isLoading || !originalImage}
                        className="w-full flex items-center justify-center gap-2 bg-brand-primary hover:bg-brand-secondary text-white font-bold py-3 px-4 rounded-lg transition-transform duration-200 transform hover:scale-105 disabled:opacity-50 disabled:cursor-not-allowed disabled:scale-100"
                    >
                        <EditIcon />
                        {isLoading ? 'Editing...' : 'Apply Edit'}
                    </button>
                    {error && <p className="text-red-400 text-sm mt-4">{error}</p>}
                </div>

                {/* Image Display */}
                <div className="lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="flex flex-col items-center">
                        <h3 className="font-semibold text-lg mb-2 text-white">Original</h3>
                        <div className="w-full aspect-square bg-base-300/50 rounded-lg flex items-center justify-center border-2 border-dashed border-base-300">
                            {originalImage ? (
                                <img src={originalImage.url} alt="Original" className="w-full h-full object-contain rounded-lg"/>
                            ) : (
                                <p className="text-base-content">Upload an image to start</p>
                            )}
                        </div>
                    </div>
                    <div className="flex flex-col items-center">
                        <h3 className="font-semibold text-lg mb-2 text-white">Edited</h3>
                        <div className="w-full aspect-square bg-base-300/50 rounded-lg flex items-center justify-center border-2 border-dashed border-base-300 relative overflow-hidden">
                           {isLoading && <div className="absolute inset-0 bg-base-200/80 backdrop-blur-sm flex items-center justify-center"><div className="w-10 h-10 border-4 border-base-300 border-t-brand-primary rounded-full animate-spin"></div></div>}
                            {editedContent?.image ? (
                                <img src={editedContent.image} alt="Edited" className="w-full h-full object-contain rounded-lg"/>
                            ) : (
                                <div className="text-center p-4">
                                     <SparklesIcon className="mx-auto h-12 w-12 text-base-300"/>
                                     <p className="mt-2 text-base-content">Your edited image will appear here</p>
                                </div>
                            )}
                        </div>
                         {editedContent?.text && <p className="text-sm mt-3 p-3 bg-base-100 rounded-md text-center">{editedContent.text}</p>}
                    </div>
                </div>
            </div>
        </div>
    );
};
