import { GoogleGenAI, Modality, GenerateContentResponse } from "@google/genai";

if (!process.env.API_KEY) {
    throw new Error("API_KEY environment variable not set");
}

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

const getErrorMessage = (error: unknown): string => {
    if (error instanceof Error) {
        if (error.message.includes('API key not valid')) {
            return "Invalid API Key. Please check your configuration.";
        }
        if (error.message.includes('prompt was blocked')) {
            return "Prompt was blocked due to safety settings. Please modify your prompt and try again.";
        }
        return error.message;
    }
    return "An unknown error occurred.";
}

export const generateImages = async (
    prompt: string,
    numberOfImages: number,
    aspectRatio: string
): Promise<string[]> => {
    try {
        const response = await ai.models.generateImages({
            model: 'imagen-4.0-generate-001',
            prompt,
            config: {
                numberOfImages,
                outputMimeType: 'image/jpeg',
                aspectRatio,
            },
        });

        return response.generatedImages.map(
            (img) => `data:image/jpeg;base64,${img.image.imageBytes}`
        );
    } catch (error) {
        console.error("Error generating images:", error);
        throw new Error(`Failed to generate images: ${getErrorMessage(error)}`);
    }
};

export interface EditedContent {
  image?: string;
  text?: string;
}

export const editImage = async (
    base64ImageData: string,
    mimeType: string,
    prompt: string
): Promise<EditedContent> => {
    try {
        const instructionalPrompt = `Using the provided image as a reference for the main character, style, or subject, generate a new image that places them in the following scene: "${prompt}"`;

        const response: GenerateContentResponse = await ai.models.generateContent({
            model: 'gemini-2.5-flash-image-preview',
            contents: {
                parts: [
                    {
                        inlineData: {
                            data: base64ImageData,
                            mimeType: mimeType,
                        },
                    },
                    { text: instructionalPrompt },
                ],
            },
            config: {
                responseModalities: [Modality.IMAGE, Modality.TEXT],
            },
        });
        
        const result: EditedContent = {};
        
        if (response.candidates && response.candidates.length > 0 && response.candidates[0].content.parts) {
            for (const part of response.candidates[0].content.parts) {
                if (part.inlineData) {
                    result.image = `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
                } else if (part.text) {
                    result.text = part.text;
                }
            }
        }

        if (!result.image) {
           throw new Error("The model did not return an edited image.");
        }

        return result;

    } catch (error) {
        console.error("Error editing image:", error);
        throw new Error(`Failed to edit image: ${getErrorMessage(error)}`);
    }
};