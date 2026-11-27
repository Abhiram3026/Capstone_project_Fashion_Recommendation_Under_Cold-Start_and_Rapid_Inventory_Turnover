import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, ImagePlus, Search, Trash2 } from 'lucide-react';
import { Product, RecommendationResult } from '../types';
import { SafeImage } from './SafeImage';

type SearchMode = 'image' | 'attributes';
type SupportedImageType = 'image/jpeg' | 'image/png' | 'image/webp';

interface VisualSearchScreenProps {
  onSelectProduct: (product: Product) => void;
}

interface ImageSearchResponse {
  method: string;
  catalogImagesCompared: number;
  analysisNote: string;
  matches: RecommendationResult[];
}

const imageTypes = new Set<SupportedImageType>([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const categories = [
  'Outerwear',
  'Dresses',
  'Tops',
  'Bottoms',
  'Footwear',
  'Accessories',
];

export const VisualSearchScreen: React.FC<VisualSearchScreenProps> = ({
  onSelectProduct,
}) => {
  const [mode, setMode] = useState<SearchMode>('image');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedColor, setSelectedColor] = useState('#808080');
  const [selectedCategory, setSelectedCategory] = useState('Outerwear');
  const [selectedStyle, setSelectedStyle] = useState('');
  const [excludeOutOfStock, setExcludeOutOfStock] = useState(true);
  const [results, setResults] = useState<RecommendationResult[]>([]);
  const [analysisNote, setAnalysisNote] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(selectedFile);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [selectedFile]);

  const selectImage = (file: File) => {
    if (!imageTypes.has(file.type as SupportedImageType)) {
      setErrorMessage('Choose a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      setErrorMessage('Choose an image between 1 byte and 5 MB.');
      return;
    }
    setSelectedFile(file);
    setResults([]);
    setHasSearched(false);
    setErrorMessage(null);
  };

  const clearImage = () => {
    setSelectedFile(null);
    setResults([]);
    setHasSearched(false);
    setErrorMessage(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const getErrorDetail = async (response: Response) => {
    const data = await response.json().catch(() => null);
    return typeof data?.detail === 'string'
      ? data.detail
      : `Search request failed (HTTP ${response.status}).`;
  };

  const runImageSearch = async () => {
    if (!selectedFile) {
      setErrorMessage('Upload an image before starting image search.');
      return;
    }
    setIsSearching(true);
    setHasSearched(true);
    setErrorMessage(null);
    setResults([]);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('The selected image could not be read.'));
        reader.onload = () => {
          if (typeof reader.result !== 'string') {
            reject(new Error('The selected image could not be read.'));
            return;
          }
          resolve(reader.result);
        };
        reader.readAsDataURL(selectedFile);
      });
      const response = await fetch('/api/visual-search/image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: dataUrl.slice(dataUrl.indexOf(',') + 1),
          mimeType: selectedFile.type as SupportedImageType,
          method: 'imagenet_resnet50',
          excludeOutOfStock,
        }),
      });
      if (!response.ok) throw new Error(await getErrorDetail(response));
      const data: ImageSearchResponse = await response.json();
      setResults(Array.isArray(data.matches) ? data.matches : []);
      setAnalysisNote(data.analysisNote || '');
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Image search could not be completed.',
      );
    } finally {
      setIsSearching(false);
    }
  };

  const runAttributeSearch = async () => {
    setIsSearching(true);
    setHasSearched(true);
    setErrorMessage(null);
    setResults([]);
    try {
      const response = await fetch('/api/visual-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          colorHex: selectedColor,
          category: selectedCategory,
          styleKeyword: selectedStyle,
          excludeOutOfStock,
        }),
      });
      if (!response.ok) throw new Error(await getErrorDetail(response));
      const data = await response.json();
      setResults(Array.isArray(data.matches) ? data.matches : []);
      setAnalysisNote(
        'This search uses only the category, exact color code, and style text entered below. No image pixels are analyzed.',
      );
    } catch (error: unknown) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Attribute search could not be completed.',
      );
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 pb-16">
      <header className="max-w-3xl space-y-3">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C9AD82]">
          Discover by image
        </p>
        <h1 className="font-editorial text-4xl font-semibold tracking-tight text-[#F5F5F5] sm:text-5xl">
          Find a visual match
        </h1>
        <p className="max-w-2xl text-sm leading-6 text-[#A3A3A3]">
          Image search compares uploaded pixels and catalog photos using the same
          ImageNet-pretrained ResNet50 features. This is not fashion-fine-tuned and
          does not provide calibrated confidence or guarantee garment recognition.
        </p>
      </header>

      <div className="flex flex-wrap gap-2 border-b border-[#303030] pb-4">
        <button
          type="button"
          onClick={() => {
            setMode('image');
            setResults([]);
            setHasSearched(false);
            setAnalysisNote('');
          }}
          className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
            mode === 'image'
              ? 'bg-[#C9AD82] text-[#141414]'
              : 'border border-[#303030] text-[#A3A3A3] hover:text-white'
          }`}
        >
          ImageNet image search
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('attributes');
            setResults([]);
            setHasSearched(false);
            setAnalysisNote('');
          }}
          className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${
            mode === 'attributes'
              ? 'bg-[#C9AD82] text-[#141414]'
              : 'border border-[#303030] text-[#A3A3A3] hover:text-white'
          }`}
        >
          Manual attribute search
        </button>
      </div>

      <section className="grid gap-6 rounded-3xl border border-[#303030] bg-[#141414] p-5 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.85fr)]">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#F5F5F5]">
                {mode === 'image' ? 'Upload a reference image' : 'Reference image'}
              </h2>
              <p className="mt-1 text-xs text-[#8A8A8A]">
                JPEG, PNG, or WebP · up to 5 MB
              </p>
            </div>
            {selectedFile && (
              <button
                type="button"
                onClick={clearImage}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs text-[#A3A3A3] hover:bg-[#1C1C1C] hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setIsDragging(false);
              const file = event.dataTransfer.files[0];
              if (file) selectImage(file);
            }}
            className={`relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-2xl border border-dashed text-center ${
              isDragging
                ? 'border-[#C9AD82] bg-[#1C1C1C]'
                : 'border-[#4A4540] bg-[#101010] hover:border-[#C9AD82]'
            }`}
            aria-label="Choose or drop a reference image"
          >
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Selected reference image"
                className="absolute inset-0 h-full w-full object-contain"
              />
            ) : (
              <span className="flex max-w-xs flex-col items-center gap-3 px-5">
                <ImagePlus className="h-8 w-8 text-[#C9AD82]" />
                <span className="text-sm font-medium text-[#E5E5E5]">
                  Choose an image or drag it here
                </span>
                <span className="text-xs leading-5 text-[#8A8A8A]">
                  {mode === 'image'
                    ? 'Your uploaded pixels will be compared with available catalog photos.'
                    : 'In manual mode, the uploaded image is only a preview.'}
                </span>
              </span>
            )}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) selectImage(file);
            }}
          />
          {selectedFile && (
            <p className="truncate text-xs text-[#8A8A8A]">{selectedFile.name}</p>
          )}
        </div>

        <div className="flex flex-col justify-between gap-6">
          <div className="space-y-5">
            <div className="rounded-2xl border border-[#303030] bg-[#101010] p-4">
              <h3 className="text-sm font-semibold text-[#F5F5F5]">
                {mode === 'image' ? 'Pretrained visual-feature matching' : 'Manual catalog attributes'}
              </h3>
              <p className="mt-2 text-xs leading-5 text-[#A3A3A3]">
                {mode === 'image'
                  ? 'The server encodes the uploaded photo and available catalog images with the same 2048-dimensional ImageNet ResNet50 representation, then ranks by cosine similarity. The encoder is not fashion-fine-tuned and does not identify garment type, shape, or style reliably.'
                  : 'This separate fallback scores the category, exact color code, and style text you supply. It does not inspect the reference image.'}
              </p>
            </div>

            {mode === 'attributes' && (
              <div className="space-y-4">
                <label className="block space-y-1.5 text-xs text-[#A3A3A3]">
                  <span>Category</span>
                  <select
                    value={selectedCategory}
                    onChange={(event) => setSelectedCategory(event.target.value)}
                    className="w-full rounded-xl border border-[#303030] bg-[#101010] px-3 py-3 text-sm text-[#F5F5F5]"
                  >
                    {categories.map((category) => (
                      <option key={category} value={category}>{category}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1.5 text-xs text-[#A3A3A3]">
                  <span>Color</span>
                  <span className="flex gap-3">
                    <input
                      type="color"
                      value={selectedColor}
                      onChange={(event) => setSelectedColor(event.target.value)}
                      className="h-11 w-14 rounded-lg border border-[#303030] bg-[#101010] p-1"
                      aria-label="Choose a color"
                    />
                    <input
                      type="text"
                      value={selectedColor}
                      onChange={(event) => setSelectedColor(event.target.value)}
                      pattern="^#[0-9a-fA-F]{6}$"
                      className="min-w-0 flex-1 rounded-xl border border-[#303030] bg-[#101010] px-3 text-sm text-[#F5F5F5]"
                      aria-label="Color hex code"
                    />
                  </span>
                </label>
                <label className="block space-y-1.5 text-xs text-[#A3A3A3]">
                  <span>Style keyword</span>
                  <input
                    type="text"
                    value={selectedStyle}
                    onChange={(event) => setSelectedStyle(event.target.value)}
                    placeholder="Optional catalog style text"
                    className="w-full rounded-xl border border-[#303030] bg-[#101010] px-3 py-3 text-sm text-[#F5F5F5]"
                  />
                </label>
              </div>
            )}

            <label className="flex items-start gap-3 text-xs leading-5 text-[#A3A3A3]">
              <input
                type="checkbox"
                checked={excludeOutOfStock}
                onChange={(event) => setExcludeOutOfStock(event.target.checked)}
                className="mt-0.5 accent-[#C9AD82]"
              />
              Exclude products with no available stock
            </label>
          </div>

          <button
            type="button"
            onClick={mode === 'image' ? runImageSearch : runAttributeSearch}
            disabled={isSearching || (mode === 'image' && !selectedFile)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#C9AD82] px-5 py-3.5 text-sm font-semibold text-[#141414] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {mode === 'image' ? <Camera className="h-4 w-4" /> : <Search className="h-4 w-4" />}
            {isSearching ? 'Searching catalog…' : mode === 'image' ? 'Search by image' : 'Search by attributes'}
          </button>
        </div>
      </section>

      {errorMessage && (
        <div role="alert" className="flex items-start gap-3 rounded-2xl border border-red-900/60 bg-red-950/30 p-4 text-sm text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {hasSearched && !isSearching && !errorMessage && results.length === 0 && (
        <div className="rounded-2xl border border-[#303030] bg-[#141414] p-8 text-center">
          <p className="font-medium text-[#F5F5F5]">No matching products found</p>
          <p className="mt-2 text-sm text-[#8A8A8A]">
            Try another image, include unavailable items, or use manual attributes.
          </p>
        </div>
      )}

      {results.length > 0 && (
        <section className="space-y-5" aria-live="polite">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C9AD82]">
                {mode === 'image' ? 'ImageNet visual-similarity results' : 'Attribute-search results'}
              </p>
              <h2 className="mt-1 font-editorial text-2xl text-[#F5F5F5]">
                {results.length} catalog matches
              </h2>
            </div>
            <p className="max-w-xl text-xs leading-5 text-[#8A8A8A]">{analysisNote}</p>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {results.map((result) => (
              <article
                key={result.product.id}
                className="overflow-hidden rounded-2xl border border-[#303030] bg-[#141414]"
              >
                <div className="aspect-[4/5] bg-[#101010]">
                  <SafeImage src={result.product.imageUrl} alt={result.product.name} />
                </div>
                <div className="space-y-2 p-3">
                  <p className="line-clamp-1 text-sm font-medium text-[#F5F5F5]">
                    {result.product.name}
                  </p>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#A3A3A3]">
                    <span>{result.product.category}</span>
                    <span className="font-mono">
                      {mode === 'image' ? 'Image similarity' : 'Attribute score'} {result.similarityScore.toFixed(3)}
                    </span>
                  </div>
                  <p className="font-semibold text-[#F5F5F5]">
                    ${result.product.price.toFixed(2)}
                  </p>
                  <button
                    type="button"
                    onClick={() => onSelectProduct(result.product)}
                    className="w-full rounded-xl border border-[#4A4540] py-2 text-xs font-medium text-[#E5E5E5] transition-colors hover:bg-[#1C1C1C]"
                  >
                    View item
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
