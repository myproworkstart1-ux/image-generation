import React, { useState } from 'react';
import { ImageGenerator } from './components/ImageGenerator';
import { ImageEditor } from './components/ImageEditor';
import { CharacterReference } from './components/CharacterReference';
import { GenerateIcon, EditIcon, LogoIcon, ReferenceIcon } from './components/common/Icons';

type Tab = 'generate' | 'edit' | 'characterReference';

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<Tab>('generate');

  const renderTabContent = () => {
    switch (activeTab) {
      case 'generate':
        return <ImageGenerator />;
      case 'edit':
        return <ImageEditor />;
      case 'characterReference':
        return <CharacterReference />;
      default:
        return null;
    }
  };

  const TabButton: React.FC<{ tabName: Tab; label: string; icon: React.ReactNode }> = ({ tabName, label, icon }) => (
    <button
      onClick={() => setActiveTab(tabName)}
      className={`flex items-center justify-center gap-2 px-4 py-3 text-sm font-medium rounded-lg transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-base-100 focus-visible:ring-brand-primary ${
        activeTab === tabName
          ? 'bg-brand-primary text-white'
          : 'text-base-content hover:bg-base-200 hover:text-white'
      }`}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <div className="min-h-screen bg-base-100 font-sans">
      <main className="container mx-auto px-4 py-8">
        <header className="text-center mb-10">
          <div className="flex items-center justify-center gap-4 mb-4">
             <LogoIcon className="w-12 h-12 text-brand-primary" />
             <h1 className="text-4xl md:text-5xl font-extrabold text-white tracking-tight">
                AI Image <span className="text-brand-primary">Studio</span>
             </h1>
          </div>
          <p className="max-w-2xl mx-auto text-lg text-base-content">
            Create stunning visuals with text prompts or edit existing images with precision.
          </p>
        </header>

        <div className="flex justify-center mb-8">
          <div className="p-1.5 bg-base-200 rounded-xl flex flex-wrap justify-center gap-2">
            <TabButton tabName="generate" label="Generate Images" icon={<GenerateIcon />} />
            <TabButton tabName="edit" label="Edit Image" icon={<EditIcon />} />
            <TabButton tabName="characterReference" label="Character Reference" icon={<ReferenceIcon />} />
          </div>
        </div>

        <div className="w-full max-w-7xl mx-auto">
          {renderTabContent()}
        </div>
      </main>
       <footer className="text-center py-6 text-sm text-base-300">
        <p>Powered by Google Gemini. All generated content is AI-based.</p>
      </footer>
    </div>
  );
};

export default App;