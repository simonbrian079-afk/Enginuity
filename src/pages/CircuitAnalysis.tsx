import { useState, useRef } from 'react';
import { motion } from 'framer-motion';
import { Upload, ImagePlus, AlertCircle } from 'lucide-react';
import ImageAnalyzer from '../components/ImageAnalyzer';
import { runImagePipeline, type PipelineResult } from '../lib/pipeline';
import { saveHistory } from '../lib/supabase';
import { useTheme } from '../lib/theme';

interface Props {
  onSolve: (query: string, result: PipelineResult) => void;
}

export default function CircuitAnalysis({ onSolve }: Props) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [image, setImage] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const pick = (file: File | undefined | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Choose an image file (PNG or JPG).');
      return;
    }
    setError('');
    setImage(file);
  };

  const handleImageComplete = async () => {
    if (!image) return;
    setError('');
    try {
      const { query, result } = await runImagePipeline(image);
      void saveHistory({ query, result: result.solution });
      setImage(null);
      onSolve(query, result);
    } catch (err) {
      // Back to the drop zone with a reason, instead of leaving the analyser stuck
      setImage(null);
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'That image could not be read. Try a clearer, straight-on photo of the circuit.'
      );
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="p-8"
      style={{ maxWidth: '860px', margin: '0 auto' }}
    >
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="mb-8"
      >
        <h2 className={`text-xl font-semibold font-mono ${isDark ? 'text-primary-400' : 'text-primary-700'}`}>
          Circuit analysis
        </h2>
        <p className={`text-sm mt-1 ${isDark ? 'text-slate-500' : 'text-slate-500'}`}>
          Upload a picture of a circuit, or of a question that includes one. Enginuity reads it, solves it and shows the working.
        </p>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        role="button"
        tabIndex={0}
        aria-label="Upload a circuit image"
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileRef.current?.click();
          }
        }}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          pick(e.dataTransfer.files[0]);
        }}
        onClick={() => fileRef.current?.click()}
        className={`rounded-3xl border-2 border-dashed p-12 text-center cursor-pointer transition-all duration-200 ${
          dragging
            ? isDark
              ? 'border-primary-400 bg-primary-900/20'
              : 'border-primary-500 bg-primary-50'
            : isDark
              ? 'border-white/10 hover:border-primary-500/40 hover:bg-primary-900/10'
              : 'border-slate-300 hover:border-primary-400 hover:bg-primary-50/50'
        }`}
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }}
        />
        <div className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4 ${
          isDark ? 'bg-primary-900/40 text-primary-400' : 'bg-primary-100 text-primary-700'
        }`}>
          <Upload size={24} strokeWidth={1.5} />
        </div>
        <p className={`font-medium mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
          Drop a circuit image here
        </p>
        <p className={`text-sm ${isDark ? 'text-slate-600' : 'text-slate-500'}`}>
          PNG or JPG. A straight-on, well-lit photo gives the best reading.
        </p>
        <div className="flex items-center gap-2 justify-center mt-4">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); fileRef.current?.click(); }}
            className={`flex items-center gap-2 text-xs px-3 py-1.5 rounded-lg font-medium transition-all ${
              isDark
                ? 'bg-primary-900/40 text-primary-400 hover:bg-primary-900/60'
                : 'bg-primary-100 text-primary-700 hover:bg-primary-200'
            }`}
          >
            <ImagePlus size={12} />
            Browse files
          </button>
        </div>
      </motion.div>

      {error && (
        <p
          role="alert"
          className={`mt-5 flex items-start gap-2 text-sm leading-6 ${isDark ? 'text-red-300' : 'text-red-700'}`}
        >
          <AlertCircle size={16} className="mt-1 shrink-0" />
          {error}
        </p>
      )}

      {image && (
        <ImageAnalyzer
          image={image}
          onComplete={handleImageComplete}
          onCancel={() => setImage(null)}
        />
      )}
    </motion.div>
  );
}