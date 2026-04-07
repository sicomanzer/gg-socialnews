'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { GoogleGenAI, Type } from '@google/genai';
import Image from 'next/image';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Newspaper, 
  Car, 
  Cpu, 
  RefreshCw, 
  Image as ImageIcon, 
  Facebook, 
  Twitter,
  Linkedin,
  Copy, 
  CheckCircle2, 
  ExternalLink,
  Loader2,
  AlertCircle,
  Calendar,
  TrendingUp,
  LineChart,
  Video,
  Save,
  FileText,
  LayoutDashboard,
  Trash2
} from 'lucide-react';

// Category type
type Category = 'Technology' | 'Electric Vehicles' | 'Artificial Intelligence' | 'Finance and Investment' | 'Stocks';

interface NewsItem {
  title: string;
  summary: string;
  sourceName: string;
  url: string;
  videoUrl?: string;
  fullSummary?: string;
  tags?: string[];
}

interface GeneratedPost {
  text: string;
  imageUrl: string | null;
  isDraft?: boolean;
  newsItem?: NewsItem;
  scheduledDate?: string;
}

export default function NewsDashboard() {
  // Initialize Gemini API inside the component to ensure it's client-side and avoids module-load issues
  const ai = useMemo(() => new GoogleGenAI({ apiKey: process.env.NEXT_PUBLIC_GEMINI_API_KEY || '' }), []);

  const [activeCategory, setActiveCategory] = useState<Category>('Technology');
  const [viewMode, setViewMode] = useState<'news' | 'drafts' | 'calendar'>('news');
  const [isFetching, setIsFetching] = useState(false);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [imageAspectRatio, setImageAspectRatio] = useState<"1:1" | "16:9">("1:1");
  const [imageStyle, setImageStyle] = useState<string>("Modern Cinematic");
  const [draftModeEnabled, setDraftModeEnabled] = useState(false);
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  
  // State for generated posts, keyed by news item URL
  const [generatedPosts, setGeneratedPosts] = useState<Record<string, GeneratedPost>>({});
  const [drafts, setDrafts] = useState<Record<string, GeneratedPost & { newsItem: NewsItem }>>({});
  const [isGenerating, setIsGenerating] = useState<Record<string, boolean>>({});
  const [isSummarizing, setIsSummarizing] = useState<Record<string, boolean>>({});
  const [copiedStates, setCopiedStates] = useState<Record<string, boolean>>({});
  const [postErrors, setPostErrors] = useState<Record<string, string>>({});
  const [scheduleDates, setScheduleDates] = useState<Record<string, string>>({});
  const [scheduledPosts, setScheduledPosts] = useState<Record<string, GeneratedPost & { newsItem: NewsItem }>>({});
  const [regenerationPrompts, setRegenerationPrompts] = useState<Record<string, string>>({});
  const [isRegeneratingImage, setIsRegeneratingImage] = useState<Record<string, boolean>>({});
  const [imageAdjustments, setImageAdjustments] = useState<Record<string, { brightness: number; contrast: number; zoom: number; blur: number }>>({});
  const [adjustmentHistory, setAdjustmentHistory] = useState<Record<string, { past: any[]; future: any[] }>>({});
  const [previewItem, setPreviewItem] = useState<NewsItem | null>(null);
  const [isGeneratingAll, setIsGeneratingAll] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [fbSettings, setFbSettings] = useState({
    token: '',
    pageId: '',
    autoFetch: false,
    fetchInterval: 60, // minutes
    autoPost: false,
    postDelay: 15, // minutes
  });
  const [lastFetchTime, setLastFetchTime] = useState<number | null>(null);

  const styleOptions = [
    { id: 'Modern Cinematic', label: 'Modern Cinematic' },
    { id: 'Epic Fantasy Art', label: 'Epic Fantasy Art' },
    { id: 'Minimalist Vector Art', label: 'Minimalist Vector Art' },
    { id: 'Cyberpunk', label: 'Cyberpunk' },
    { id: 'Watercolor', label: 'Watercolor' },
    { id: 'Photorealistic', label: 'Photorealistic' },
    { id: 'Abstract Geometric', label: 'Abstract Geometric' },
    { id: 'Vintage Poster Art', label: 'Vintage Poster Art' },
    { id: 'Anime Style', label: 'Anime Style' },
  ];

  const handleSchedule = (url: string) => {
    if (scheduleDates[url]) {
      const post = generatedPosts[url] || Object.values(drafts).find(d => d.newsItem.url === url);
      if (post) {
        const newsItem = post.newsItem || news.find(n => n.url === url);
        if (newsItem) {
          setScheduledPosts(prev => ({ 
            ...prev, 
            [url]: { ...post, newsItem, scheduledDate: scheduleDates[url] } 
          }));
          setSuccessMessage(`Post scheduled for ${new Date(scheduleDates[url]).toLocaleString()}`);
          setTimeout(() => setSuccessMessage(null), 3000);
        }
      }
    }
  };

  const summarizeAndTag = async (item: NewsItem) => {
    setIsSummarizing(prev => ({ ...prev, [item.url]: true }));
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `Summarize the full content of this news article in detail (about 2 paragraphs). Also, extract 3-5 key topics or keywords as a JSON object.
        
        Title: ${item.title}
        URL: ${item.url}
        Initial Summary: ${item.summary}`,
        config: {
          tools: [{ googleSearch: {} }],
          toolConfig: { includeServerSideToolInvocations: true },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              fullSummary: { type: Type.STRING },
              tags: { 
                type: Type.ARRAY,
                items: { type: Type.STRING }
              }
            },
            required: ['fullSummary', 'tags']
          }
        }
      });

      if (response.text) {
        const result = JSON.parse(response.text);
        setNews(prev => prev.map(n => n.url === item.url ? { ...n, fullSummary: result.fullSummary, tags: result.tags } : n));
      }
    } catch (err: any) {
      console.error("Summarization error:", err);
      setError("Failed to summarize article: " + err.message);
    } finally {
      setIsSummarizing(prev => ({ ...prev, [item.url]: false }));
    }
  };

  const regenerateImage = async (item: NewsItem, customPrompt: string) => {
    setIsRegeneratingImage(prev => ({ ...prev, [item.url]: true }));
    try {
      // Specific check for prompt length or complexity
      if (customPrompt.length > 500) {
        throw new Error("Prompt is too complex. Please try a shorter description (under 500 characters).");
      }

      const promptResponse = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `Refine this image generation prompt based on user feedback: "${customPrompt}". 
        Original context: ${item.title}. 
        Keep it descriptive and suitable for a Facebook post in style '${imageStyle}'. 
        STRICT: Do not include any text, logos, or forbidden content in the refined prompt.`,
      });
      
      const refinedPrompt = promptResponse.text || customPrompt;

      const imageResponse = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: refinedPrompt,
        config: {
          imageConfig: {
            aspectRatio: imageAspectRatio,
          }
        }
      });
      
      let newImageUrl = null;
      for (const part of imageResponse.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          newImageUrl = `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
          break;
        }
      }

      if (newImageUrl) {
        setGeneratedPosts(prev => ({
          ...prev,
          [item.url]: { ...prev[item.url], imageUrl: newImageUrl }
        }));
        // Reset adjustments for new image
        setImageAdjustments(prev => ({ ...prev, [item.url]: { brightness: 100, contrast: 100, zoom: 100, blur: 0 } }));
        setSuccessMessage("Image regenerated successfully!");
        setTimeout(() => setSuccessMessage(null), 3000);
      } else {
        // Check for safety filters or other specific API errors
        const safetyRatings = imageResponse.candidates?.[0]?.safetyRatings;
        const blocked = safetyRatings?.some(r => r.probability === 'HIGH' || r.probability === 'MEDIUM');
        if (blocked) {
          throw new Error("Image generation was blocked by safety filters. Please try a different prompt.");
        }
        throw new Error("Failed to generate new image data. The style might be unsupported or the prompt too vague.");
      }
    } catch (err: any) {
      console.error("Regeneration error:", err);
      let msg = err.message;
      if (msg.includes("fetch")) msg = "Network error. Please check your connection.";
      setPostErrors(prev => ({ ...prev, [item.url]: `Image regeneration failed: ${msg}` }));
    } finally {
      setIsRegeneratingImage(prev => ({ ...prev, [item.url]: false }));
    }
  };

  const updateAdjustment = (url: string, key: 'brightness' | 'contrast' | 'zoom' | 'blur', value: number) => {
    const current = imageAdjustments[url] || { brightness: 100, contrast: 100, zoom: 100, blur: 0 };
    
    // Save to history
    setAdjustmentHistory(prev => {
      const history = prev[url] || { past: [], future: [] };
      return {
        ...prev,
        [url]: {
          past: [...history.past, current],
          future: []
        }
      };
    });

    setImageAdjustments(prev => ({
      ...prev,
      [url]: { ...current, [key]: value }
    }));
  };

  const handleUndo = (url: string) => {
    const history = adjustmentHistory[url];
    if (!history || history.past.length === 0) return;

    const current = imageAdjustments[url];
    const previous = history.past[history.past.length - 1];
    const newPast = history.past.slice(0, -1);

    setAdjustmentHistory(prev => ({
      ...prev,
      [url]: { past: newPast, future: [current, ...history.future] }
    }));

    setImageAdjustments(prev => ({ ...prev, [url]: previous }));
  };

  const handleRedo = (url: string) => {
    const history = adjustmentHistory[url];
    if (!history || history.future.length === 0) return;

    const current = imageAdjustments[url];
    const next = history.future[0];
    const newFuture = history.future.slice(1);

    setAdjustmentHistory(prev => ({
      ...prev,
      [url]: { past: [...history.past, current], future: newFuture }
    }));

    setImageAdjustments(prev => ({ ...prev, [url]: next }));
  };

  const generateAllPosts = async () => {
    setIsGeneratingAll(true);
    const pendingNews = news.filter(item => !generatedPosts[item.url] && !drafts[item.url]);
    
    const newlyGenerated: NewsItem[] = [];
    for (const item of pendingNews) {
      await generatePost(item);
      newlyGenerated.push(item);
    }
    setIsGeneratingAll(false);
    setSuccessMessage(`Generated posts for ${pendingNews.length} items!`);
    setTimeout(() => setSuccessMessage(null), 3000);

    // Auto-post logic
    if (fbSettings.autoPost && fbSettings.token && fbSettings.pageId) {
      handleAutoPostQueue(newlyGenerated);
    }
  };

  const handleAutoPostQueue = (items: NewsItem[]) => {
    setSuccessMessage(`Auto-posting ${items.length} items with ${fbSettings.postDelay}m delay...`);
    items.forEach((item, index) => {
      setTimeout(() => {
        const post = generatedPosts[item.url];
        if (post) {
          postToFacebook(post.text, post.imageUrl, item.url);
        }
      }, index * fbSettings.postDelay * 60 * 1000);
    });
  };

  const postToFacebook = useCallback(async (text: string, imageUrl: string | null, url: string) => {
    if (!fbSettings.token || !fbSettings.pageId) return;

    try {
      let endpoint = `https://graph.facebook.com/v19.0/${fbSettings.pageId}/feed`;
      
      // If we have an image, we should post to /photos instead for better engagement
      if (imageUrl && imageUrl.startsWith('data:image')) {
        endpoint = `https://graph.facebook.com/v19.0/${fbSettings.pageId}/photos`;
        
        // Convert base64 to Blob
        const base64Data = imageUrl.split(',')[1];
        const mimeType = imageUrl.split(',')[0].split(':')[1].split(';')[0];
        const byteCharacters = atob(base64Data);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: mimeType });

        const formData = new FormData();
        formData.append('source', blob);
        formData.append('message', `${text}\n\nRead more: ${url}`);
        formData.append('access_token', fbSettings.token);

        const response = await fetch(endpoint, {
          method: 'POST',
          body: formData,
        });

        const result = await response.json();
        if (result.error) throw new Error(result.error.message);
      } else {
        // Fallback to simple feed post if no image
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            link: url,
            access_token: fbSettings.token,
          }),
        });

        const result = await response.json();
        if (result.error) throw new Error(result.error.message);
      }

      setSuccessMessage("Successfully posted to Facebook!");
      setTimeout(() => setSuccessMessage(null), 3000);
    } catch (err: any) {
      console.error("Facebook Post Error:", err);
      setError(`Facebook Post Failed: ${err.message}`);
    }
  }, [fbSettings.token, fbSettings.pageId]);

  const getNewsItems = useCallback(async (category: Category) => {
    setIsFetching(true);
    setError(null);
    
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `Search for the latest, most important news about ${category}. Return a JSON array of exactly 4 news items. Each item must have 'title', 'summary' (around 2-3 sentences explaining the core news), 'sourceName', 'url', and an optional 'videoUrl' if a relevant video (YouTube, etc.) exists for this news. Ensure the sources are reliable.`,
        config: {
          tools: [{ googleSearch: {} }],
          toolConfig: { includeServerSideToolInvocations: true },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                summary: { type: Type.STRING },
                sourceName: { type: Type.STRING },
                url: { type: Type.STRING },
                videoUrl: { type: Type.STRING },
              },
              required: ['title', 'summary', 'sourceName', 'url'],
            },
          },
        },
      });

      if (response.text) {
        const parsedNews = JSON.parse(response.text) as NewsItem[];
        setNews(parsedNews);
        return parsedNews;
      } else {
        throw new Error("No content returned from the model.");
      }
    } catch (err: any) {
      console.error("Error fetching news:", err);
      setError(err.message || "Failed to fetch news. Please try again.");
      return [];
    } finally {
      setIsFetching(false);
    }
  }, [ai]);

  const saveAsDraft = useCallback((item: NewsItem, post: GeneratedPost) => {
    setDrafts(prev => ({
      ...prev,
      [item.url]: { ...post, newsItem: item, isDraft: true }
    }));
    // Remove from generated posts if it was there
    setGeneratedPosts(prev => {
      const next = { ...prev };
      delete next[item.url];
      return next;
    });
  }, []);

  const generatePost = useCallback(async (item: NewsItem): Promise<GeneratedPost | null> => {
    setIsGenerating(prev => ({ ...prev, [item.url]: true }));
    setPostErrors(prev => ({ ...prev, [item.url]: '' }));
    
    let postText = "";
    let imageUrl: string | null = null;
    let currentStep = "Text generation";

    try {
      // 1. Generate Facebook Post Text
      const textResponse = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `Write a catchy Facebook post in Thai for this news article. 
        STRICT FORMATTING RULES:
        1. Use clear line breaks between paragraphs for readability.
        2. Use relevant emojis at the start of key points.
        3. Include a call to action at the end.
        4. Include relevant hashtags.
        5. Keep it engaging and professional.
        
        Title: ${item.title}
        Summary: ${item.summary}
        URL: ${item.url}`,
      });
      
      postText = textResponse.text || "";
      if (!postText) throw new Error("Empty text returned.");

      currentStep = "Image prompt generation";
      // 2. Generate Image Prompt
      const promptResponse = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `Write a short, highly descriptive image generation prompt (max 2 sentences, in English) for an illustration accompanying this news article. It should be visually striking, high-quality, and suitable for a Facebook post. Use the following art style: '${imageStyle}'. Do not include any text in the image. Focus on the visual elements.\n\nTitle: ${item.title}\nSummary: ${item.summary}`,
      });
      
      const imagePrompt = promptResponse.text || `A ${imageStyle} illustration`;

      currentStep = "Image generation";
      // 3. Generate Image
      const imageResponse = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: imagePrompt,
        config: {
          imageConfig: {
            aspectRatio: imageAspectRatio,
          }
        }
      });
      
      for (const part of imageResponse.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          imageUrl = `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
          break;
        }
      }
      if (!imageUrl) throw new Error("No image data returned.");

      const newPost = { text: postText, imageUrl, newsItem: item };
      
      if (draftModeEnabled) {
        saveAsDraft(item, newPost);
        setSuccessMessage("Post saved to drafts!");
      } else {
        setGeneratedPosts(prev => ({
          ...prev,
          [item.url]: newPost
        }));
        setSuccessMessage("Post generated successfully!");
      }
      setTimeout(() => setSuccessMessage(null), 3000);
      return newPost;

    } catch (err: any) {
      console.error(`Error during ${currentStep}:`, err);
      setPostErrors(prev => ({ ...prev, [item.url]: `${currentStep} failed: ${err.message}` }));
      return null;
    } finally {
      setIsGenerating(prev => ({ ...prev, [item.url]: false }));
    }
  }, [ai, imageStyle, imageAspectRatio, draftModeEnabled, saveAsDraft]);

  const processAutoPipeline = useCallback(async (items: NewsItem[]) => {
    if (!fbSettings.token || !fbSettings.pageId) {
      setError("Auto-post failed: Facebook settings are incomplete.");
      return;
    }

    setSuccessMessage(`Auto-processing ${items.length} news items...`);
    
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      
      // Skip if already generated or drafted
      if (generatedPosts[item.url] || drafts[item.url]) continue;

      // 1. Generate Post (Text + Image)
      const post = await generatePost(item);
      
      if (post && fbSettings.autoPost) {
        // 2. Wait for delay between posts to avoid spamming
        if (i > 0) {
          await new Promise(resolve => setTimeout(resolve, fbSettings.postDelay * 60 * 1000));
        }
        
        // 3. Post to Facebook
        await postToFacebook(post.text, post.imageUrl, item.url);
      }
    }
  }, [fbSettings.token, fbSettings.pageId, fbSettings.autoPost, fbSettings.postDelay, generatedPosts, drafts, generatePost, postToFacebook]);

  // Auto-fetch effect
  useEffect(() => {
    let interval: NodeJS.Timeout;
    
    const runPipeline = async () => {
      const newItems = await getNewsItems(activeCategory);
      setLastFetchTime(Date.now());
      
      if (fbSettings.autoPost && newItems.length > 0) {
        processAutoPipeline(newItems);
      }
    };

    if (fbSettings.autoFetch) {
      runPipeline(); // Initial run
      interval = setInterval(runPipeline, fbSettings.fetchInterval * 60 * 1000);
    }
    
    return () => clearInterval(interval);
  }, [fbSettings.autoFetch, fbSettings.fetchInterval, activeCategory, fbSettings.autoPost, fbSettings.token, fbSettings.pageId, getNewsItems, processAutoPipeline]);

  const deleteDraft = (url: string) => {
    setDrafts(prev => {
      const next = { ...prev };
      delete next[url];
      return next;
    });
  };

  const categories: { id: Category; icon: React.ReactNode; label: string }[] = [
    { id: 'Technology', icon: <Newspaper className="w-5 h-5" />, label: 'Technology' },
    { id: 'Electric Vehicles', icon: <Car className="w-5 h-5" />, label: 'EVs' },
    { id: 'Artificial Intelligence', icon: <Cpu className="w-5 h-5" />, label: 'AI' },
    { id: 'Finance and Investment', icon: <TrendingUp className="w-5 h-5" />, label: 'Finance' },
    { id: 'Stocks', icon: <LineChart className="w-5 h-5" />, label: 'Stocks' },
  ];

  const copyToClipboard = (text: string, url: string) => {
    navigator.clipboard.writeText(text);
    setCopiedStates(prev => ({ ...prev, [url]: true }));
    setTimeout(() => {
      setCopiedStates(prev => ({ ...prev, [url]: false }));
    }, 2000);
  };

  const copyImageToClipboard = async (base64Data: string) => {
    try {
      const response = await fetch(base64Data);
      const blob = await response.blob();
      await navigator.clipboard.write([
        new ClipboardItem({
          [blob.type]: blob
        })
      ]);
      setSuccessMessage("Image copied to clipboard!");
      setTimeout(() => setSuccessMessage(null), 2000);
    } catch (err) {
      console.error("Failed to copy image:", err);
      setError("Failed to copy image to clipboard. Your browser might not support this feature in this environment.");
      setTimeout(() => setError(null), 3000);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 font-sans pb-20">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-blue-600 p-2 rounded-lg">
              <Facebook className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-gray-900">SocialNews AI</h1>
          </div>
          
          <div className="flex items-center gap-4">
            <div className="flex items-center bg-gray-100 p-1 rounded-lg">
              <button 
                onClick={() => setViewMode('news')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
                  viewMode === 'news' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                <LayoutDashboard className="w-4 h-4" />
                News
              </button>
              <button 
                onClick={() => setViewMode('drafts')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
                  viewMode === 'drafts' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                <FileText className="w-4 h-4" />
                Drafts ({Object.keys(drafts).length})
              </button>
              <button 
                onClick={() => setViewMode('calendar')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
                  viewMode === 'calendar' ? 'bg-white text-blue-600 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                <Calendar className="w-4 h-4" />
                Calendar ({Object.keys(scheduledPosts).length})
              </button>
            </div>

            <button 
              onClick={() => setIsSettingsOpen(true)}
              className="p-2 hover:bg-gray-100 rounded-full text-gray-500 transition-colors"
              title="Settings"
            >
              <RefreshCw className="w-5 h-5" />
            </button>
          </div>

          <p className="text-sm text-gray-500 hidden sm:block">AI-Powered Content Curation</p>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {/* Success Message */}
        <AnimatePresence>
          {successMessage && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="mb-6 p-4 bg-green-50 border border-green-200 rounded-xl flex items-center gap-3 text-green-700 shadow-sm"
            >
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <p className="font-medium">{successMessage}</p>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Category Selector */}
        {viewMode === 'news' && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-8">
            <div className="flex flex-col sm:flex-row gap-4 w-full sm:w-auto">
              <div className="flex bg-white p-1 rounded-xl shadow-sm border border-gray-200 overflow-x-auto">
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setActiveCategory(cat.id)}
                    className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                      activeCategory === cat.id
                        ? 'bg-blue-50 text-blue-700'
                        : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                    }`}
                  >
                    {cat.icon}
                    {cat.label}
                  </button>
                ))}
              </div>
              
              <div className="flex bg-white p-1 rounded-xl shadow-sm border border-gray-200 overflow-x-auto">
                <button
                  onClick={() => setImageAspectRatio('1:1')}
                  className={`px-4 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    imageAspectRatio === '1:1' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
                >
                  1:1 Ratio
                </button>
                <button
                  onClick={() => setImageAspectRatio('16:9')}
                  className={`px-4 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    imageAspectRatio === '16:9' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
                >
                  16:9 Ratio
                </button>
              </div>

              <div className="flex bg-white p-1 rounded-xl shadow-sm border border-gray-200 overflow-x-auto">
                <select 
                  value={imageStyle}
                  onChange={(e) => setImageStyle(e.target.value)}
                  className="px-3 py-2 text-sm font-medium text-gray-700 bg-transparent outline-none cursor-pointer"
                >
                  {styleOptions.map(style => (
                    <option key={style.id} value={style.id}>{style.label}</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 bg-white px-4 py-2 rounded-xl shadow-sm border border-gray-200">
                <span className="text-sm font-medium text-gray-600">Draft Mode</span>
                <button
                  onClick={() => setDraftModeEnabled(!draftModeEnabled)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${
                    draftModeEnabled ? 'bg-blue-600' : 'bg-gray-200'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      draftModeEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            <button
              onClick={() => getNewsItems(activeCategory)}
              disabled={isFetching}
              className="w-full sm:w-auto flex items-center justify-center gap-2 bg-gray-900 hover:bg-gray-800 text-white px-6 py-2.5 rounded-xl font-medium transition-all disabled:opacity-70 disabled:cursor-not-allowed shadow-sm"
            >
              {isFetching ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <RefreshCw className="w-5 h-5" />
              )}
              {isFetching ? 'Fetching News...' : `Fetch ${activeCategory} News`}
            </button>

            {news.length > 0 && (
              <button
                onClick={generateAllPosts}
                disabled={isGeneratingAll || isFetching}
                className="w-full sm:w-auto flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-6 py-2.5 rounded-xl font-medium transition-all disabled:opacity-70 shadow-sm"
              >
                {isGeneratingAll ? <Loader2 className="w-5 h-5 animate-spin" /> : <RefreshCw className="w-5 h-5" />}
                Generate All Posts
              </button>
            )}
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="mb-8 p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3 text-red-700">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <p>{error}</p>
          </div>
        )}

        {/* Empty State */}
        {!isFetching && news.length === 0 && !error && (
          <div className="text-center py-20 bg-white rounded-2xl border border-gray-200 border-dashed">
            <div className="bg-gray-50 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
              <Newspaper className="w-8 h-8 text-gray-400" />
            </div>
            <h3 className="text-lg font-medium text-gray-900 mb-2">No news fetched yet</h3>
            <p className="text-gray-500 max-w-md mx-auto">
              Select a category and click the fetch button to get the latest news and generate Facebook posts.
            </p>
          </div>
        )}

        {/* Loading State */}
        {isFetching && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="bg-white rounded-2xl p-6 border border-gray-200 shadow-sm animate-pulse">
                <div className="h-6 bg-gray-200 rounded w-3/4 mb-4"></div>
                <div className="h-4 bg-gray-200 rounded w-full mb-2"></div>
                <div className="h-4 bg-gray-200 rounded w-5/6 mb-6"></div>
                <div className="flex justify-between items-center">
                  <div className="h-4 bg-gray-200 rounded w-1/4"></div>
                  <div className="h-10 bg-gray-200 rounded w-32"></div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* News Grid */}
        {viewMode === 'news' && !isFetching && news.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <AnimatePresence mode="popLayout">
              {news.filter(item => !selectedTag || item.tags?.includes(selectedTag)).map((item, index) => (
                <motion.div
                  key={`${item.url}-${index}`}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: index * 0.1 }}
                  className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden flex flex-col"
                >
                  <div className="p-6 flex-grow">
                    <div className="flex items-center justify-between mb-3">
                      <span className="px-2.5 py-1 bg-gray-100 text-gray-600 text-xs font-semibold rounded-md uppercase tracking-wider">
                        {item.sourceName}
                      </span>
                      {item.videoUrl && (
                        <span className="flex items-center gap-1 text-red-600 text-xs font-bold uppercase">
                          <Video className="w-3 h-3" /> Video
                        </span>
                      )}
                    </div>
                    <h2 className="text-xl font-bold text-gray-900 mb-3 leading-tight">
                      {item.title}
                    </h2>
                    <p className="text-gray-600 mb-4 line-clamp-3">
                      {item.summary}
                    </p>

                    {item.fullSummary && (
                      <motion.div 
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        className="mb-4 p-4 bg-blue-50/50 rounded-xl border border-blue-100 text-sm text-gray-700 leading-relaxed"
                      >
                        <h4 className="font-bold text-blue-800 mb-1 flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5" /> AI Detailed Summary
                        </h4>
                        {item.fullSummary}
                      </motion.div>
                    )}

                    {item.tags && item.tags.length > 0 && (
                      <div className="flex flex-wrap gap-2 mb-4">
                        {item.tags.map(tag => (
                          <button
                            key={tag}
                            onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
                            className={`px-2.5 py-1 rounded-full text-xs font-medium transition-all ${
                              selectedTag === tag 
                                ? 'bg-blue-600 text-white shadow-md scale-105' 
                                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                            }`}
                          >
                            #{tag}
                          </button>
                        ))}
                      </div>
                    )}

                    {item.videoUrl && (
                      <div className="mb-4">
                        <a 
                          href={item.videoUrl} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="flex items-center gap-2 bg-red-50 text-red-700 p-3 rounded-xl border border-red-100 hover:bg-red-100 transition-colors"
                        >
                          <Video className="w-5 h-5" />
                          <span className="text-sm font-bold">Watch Related Video</span>
                          <ExternalLink className="w-3 h-3 ml-auto" />
                        </a>
                      </div>
                    )}
                    
                    <div className="flex items-center justify-between mt-auto pt-4 border-t border-gray-100">
                      <div className="flex items-center gap-3">
                        <a 
                          href={item.url} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="text-blue-600 hover:text-blue-800 text-sm font-medium flex items-center gap-1 mr-2"
                        >
                          Read original <ExternalLink className="w-3.5 h-3.5" />
                        </a>

                        {!item.fullSummary && (
                          <button
                            onClick={() => summarizeAndTag(item)}
                            disabled={isSummarizing[item.url]}
                            className="text-gray-500 hover:text-blue-600 flex items-center gap-1.5 text-sm font-medium transition-colors disabled:opacity-50"
                          >
                            {isSummarizing[item.url] ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <FileText className="w-3.5 h-3.5" />
                            )}
                            {isSummarizing[item.url] ? 'Summarizing...' : 'Summarize & Tag'}
                          </button>
                        )}
                        
                        {/* Social Share Buttons */}
                        <a
                          href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(item.url)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-gray-400 hover:text-blue-600 transition-colors"
                          title="Share on Facebook"
                        >
                          <Facebook className="w-4 h-4" />
                        </a>
                        <a
                          href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(item.url)}&text=${encodeURIComponent(item.title)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-gray-400 hover:text-sky-500 transition-colors"
                          title="Share on Twitter"
                        >
                          <Twitter className="w-4 h-4" />
                        </a>
                        <a
                          href={`https://www.linkedin.com/shareArticle?mini=true&url=${encodeURIComponent(item.url)}&title=${encodeURIComponent(item.title)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-gray-400 hover:text-blue-700 transition-colors"
                          title="Share on LinkedIn"
                        >
                          <Linkedin className="w-4 h-4" />
                        </a>
                      </div>
                      
                      {!generatedPosts[item.url] && (
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => setPreviewItem(item)}
                            className="flex items-center gap-2 bg-gray-100 hover:bg-gray-200 text-gray-700 px-4 py-2 rounded-lg font-medium transition-colors"
                          >
                            Preview
                          </button>
                          <button
                            onClick={() => generatePost(item)}
                            disabled={isGenerating[item.url]}
                            className="flex items-center gap-2 bg-blue-50 hover:bg-blue-100 text-blue-700 px-4 py-2 rounded-lg font-medium transition-colors disabled:opacity-50"
                          >
                            {isGenerating[item.url] ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <ImageIcon className="w-4 h-4" />
                            )}
                            {isGenerating[item.url] ? 'Generating...' : 'Create FB Post'}
                          </button>
                        </div>
                      )}
                    </div>

                    {postErrors[item.url] && (
                      <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-red-700 text-sm">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <p>{postErrors[item.url]}</p>
                      </div>
                    )}
                  </div>

                  {/* Generated Post Section */}
                  {generatedPosts[item.url] && (
                    <motion.div 
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      className="border-t border-gray-100 bg-gray-50 p-6"
                    >
                      <div className="flex items-center justify-between mb-4">
                        <div className="flex flex-col">
                          <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                            <Facebook className="w-4 h-4 text-blue-600" />
                            Facebook Post Ready
                          </h3>
                          <div className="mt-1 flex items-center gap-2">
                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${
                              generatedPosts[item.url].text.length > 2000 ? 'bg-red-100 text-red-700' : 'bg-gray-200 text-gray-600'
                            }`}>
                              {generatedPosts[item.url].text.length} chars
                            </span>
                            {generatedPosts[item.url].text.length > 2000 && (
                              <span className="text-[10px] text-red-600 font-medium flex items-center gap-0.5">
                                <AlertCircle className="w-2.5 h-2.5" /> Too long for FB?
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => saveAsDraft(item, generatedPosts[item.url])}
                            className="text-gray-500 hover:text-blue-600 flex items-center gap-1.5 text-sm font-medium bg-white px-3 py-1.5 rounded-md border border-gray-200 shadow-sm"
                          >
                            <Save className="w-4 h-4" /> Save Draft
                          </button>
                          <button
                            onClick={() => copyToClipboard(generatedPosts[item.url].text, item.url)}
                            className="text-gray-500 hover:text-gray-900 flex items-center gap-1.5 text-sm font-medium bg-white px-3 py-1.5 rounded-md border border-gray-200 shadow-sm"
                          >
                            {copiedStates[item.url] ? (
                              <><CheckCircle2 className="w-4 h-4 text-green-500" /> Copied</>
                            ) : (
                              <><Copy className="w-4 h-4" /> Copy Text</>
                            )}
                          </button>
                        </div>
                      </div>
                      
                      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm mb-4 whitespace-pre-wrap text-sm text-gray-800 leading-relaxed">
                        {generatedPosts[item.url].text}
                      </div>

                      {generatedPosts[item.url].imageUrl ? (
                        <div className="space-y-4">
                          <div className="rounded-xl overflow-hidden border border-gray-200 shadow-sm relative group bg-black">
                            <Image 
                              src={generatedPosts[item.url].imageUrl!} 
                              alt="Generated illustration" 
                              width={800}
                              height={800}
                              referrerPolicy="no-referrer"
                              className="w-full h-auto object-cover transition-all duration-200"
                              style={{
                                filter: `brightness(${imageAdjustments[item.url]?.brightness ?? 100}%) contrast(${imageAdjustments[item.url]?.contrast ?? 100}%) blur(${imageAdjustments[item.url]?.blur ?? 0}px)`,
                                transform: `scale(${(imageAdjustments[item.url]?.zoom ?? 100) / 100})`,
                              }}
                            />
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center gap-3 opacity-0 group-hover:opacity-100">
                              <a 
                                href={generatedPosts[item.url].imageUrl!} 
                                download={`socialnews-${Date.now()}.png`}
                                className="bg-white text-gray-900 px-4 py-2 rounded-lg text-sm font-bold shadow-lg transform translate-y-2 group-hover:translate-y-0 transition-all hover:bg-gray-50"
                              >
                                Download
                              </a>
                              <button 
                                onClick={() => copyImageToClipboard(generatedPosts[item.url].imageUrl!)}
                                className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-bold shadow-lg transform translate-y-2 group-hover:translate-y-0 transition-all hover:bg-blue-700 flex items-center gap-2"
                              >
                                <Copy className="w-4 h-4" />
                                Copy Image
                              </button>
                            </div>
                          </div>

                          {/* Image Adjustments */}
                          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm space-y-3">
                            <div className="flex items-center justify-between">
                              <h4 className="text-xs font-bold text-gray-500 uppercase flex items-center gap-1.5">
                                <ImageIcon className="w-3.5 h-3.5" /> Visual Adjustments
                              </h4>
                              <div className="flex items-center gap-2">
                                <button 
                                  onClick={() => handleUndo(item.url)}
                                  disabled={!adjustmentHistory[item.url]?.past.length}
                                  className="p-1 hover:bg-gray-100 rounded disabled:opacity-30"
                                  title="Undo"
                                >
                                  <RefreshCw className="w-3.5 h-3.5 rotate-180" />
                                </button>
                                <button 
                                  onClick={() => handleRedo(item.url)}
                                  disabled={!adjustmentHistory[item.url]?.future.length}
                                  className="p-1 hover:bg-gray-100 rounded disabled:opacity-30"
                                  title="Redo"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                              <div className="space-y-1">
                                <label className="text-[10px] font-bold text-gray-400 uppercase">Brightness</label>
                                <input 
                                  type="range" min="50" max="150" step="1"
                                  value={imageAdjustments[item.url]?.brightness ?? 100}
                                  onChange={(e) => updateAdjustment(item.url, 'brightness', parseInt(e.target.value))}
                                  className="w-full h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[10px] font-bold text-gray-400 uppercase">Contrast</label>
                                <input 
                                  type="range" min="50" max="150" step="1"
                                  value={imageAdjustments[item.url]?.contrast ?? 100}
                                  onChange={(e) => updateAdjustment(item.url, 'contrast', parseInt(e.target.value))}
                                  className="w-full h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[10px] font-bold text-gray-400 uppercase">Zoom (Crop)</label>
                                <input 
                                  type="range" min="100" max="200" step="1"
                                  value={imageAdjustments[item.url]?.zoom ?? 100}
                                  onChange={(e) => updateAdjustment(item.url, 'zoom', parseInt(e.target.value))}
                                  className="w-full h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[10px] font-bold text-gray-400 uppercase">Blur</label>
                                <input 
                                  type="range" min="0" max="10" step="0.5"
                                  value={imageAdjustments[item.url]?.blur ?? 0}
                                  onChange={(e) => updateAdjustment(item.url, 'blur', parseFloat(e.target.value))}
                                  className="w-full h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-blue-600"
                                />
                              </div>
                            </div>
                          </div>

                          {/* Image Regeneration Prompt */}
                          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
                            <h4 className="text-xs font-bold text-gray-500 uppercase mb-3 flex items-center gap-1.5">
                              <RefreshCw className="w-3.5 h-3.5" /> Re-prompt Image Generation
                            </h4>
                            <div className="flex gap-2">
                              <input 
                                type="text"
                                placeholder="Describe changes: 'Add more light', 'Change color to red'..."
                                className="flex-grow text-sm border border-gray-200 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500"
                                value={regenerationPrompts[item.url] || ''}
                                onChange={(e) => setRegenerationPrompts(prev => ({ ...prev, [item.url]: e.target.value }))}
                              />
                              <button
                                onClick={() => regenerateImage(item, regenerationPrompts[item.url])}
                                disabled={isRegeneratingImage[item.url] || !regenerationPrompts[item.url]}
                                className="bg-gray-900 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-800 transition-colors disabled:opacity-50 flex items-center gap-2 whitespace-nowrap"
                              >
                                {isRegeneratingImage[item.url] ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <RefreshCw className="w-4 h-4" />
                                )}
                                {isRegeneratingImage[item.url] ? 'Regenerating...' : 'Apply Changes'}
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="bg-gray-100 rounded-xl p-8 text-center border border-gray-200 border-dashed">
                          <ImageIcon className="w-8 h-8 text-gray-400 mx-auto mb-2" />
                          <p className="text-sm text-gray-500">Image generation failed or was skipped.</p>
                        </div>
                      )}

                      {/* Scheduling Section */}
                      <div className="mt-6 pt-4 border-t border-gray-200 flex flex-col sm:flex-row items-center justify-between gap-4">
                        <div className="flex items-center gap-4">
                          <div className="flex items-center gap-2 w-full sm:w-auto">
                            <Calendar className="w-4 h-4 text-gray-500" />
                            <input 
                              type="datetime-local" 
                              className="text-sm border border-gray-300 rounded-md px-2 py-1.5 focus:ring-2 focus:ring-blue-500 outline-none"
                              value={scheduleDates[item.url] || ''}
                              onChange={(e) => setScheduleDates(prev => ({...prev, [item.url]: e.target.value}))}
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <a
                              href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(generatedPosts[item.url].text)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2 hover:bg-sky-50 text-sky-500 rounded-lg transition-colors border border-sky-100"
                              title="Share on Twitter"
                            >
                              <Twitter className="w-4 h-4" />
                            </a>
                            <a
                              href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(item.url)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2 hover:bg-blue-50 text-blue-700 rounded-lg transition-colors border border-blue-100"
                              title="Share on LinkedIn"
                            >
                              <Linkedin className="w-4 h-4" />
                            </a>
                          </div>
                        </div>
                        <button 
                          onClick={() => handleSchedule(item.url)}
                          disabled={!scheduleDates[item.url]}
                          className="w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
                        >
                          Schedule Post
                        </button>
                      </div>
                      {scheduledPosts[item.url] && (
                        <div className="mt-3 p-3 bg-green-50 border border-green-200 rounded-lg text-sm text-green-700 flex items-center gap-2">
                          <CheckCircle2 className="w-4 h-4" />
                          Successfully scheduled for {new Date(scheduledPosts[item.url].scheduledDate || '').toLocaleString()}
                        </div>
                      )}
                    </motion.div>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}

        {/* Drafts View */}
        {viewMode === 'drafts' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {Object.keys(drafts).length === 0 ? (
              <div className="col-span-full text-center py-20 bg-white rounded-2xl border border-gray-200 border-dashed">
                <FileText className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                <h3 className="text-lg font-medium text-gray-900">No drafts saved yet</h3>
                <p className="text-gray-500">Generate a post and save it as a draft to see it here.</p>
              </div>
            ) : (
              Object.values(drafts).map((draft, idx) => (
                <motion.div 
                  key={draft.newsItem.url}
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden flex flex-col"
                >
                  <div className="p-6 bg-gray-50 border-b border-gray-100 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-blue-600" />
                      <span className="text-sm font-bold text-gray-900">Draft #{idx + 1}</span>
                    </div>
                    <button 
                      onClick={() => deleteDraft(draft.newsItem.url)}
                      className="text-red-500 hover:text-red-700 p-1.5 hover:bg-red-50 rounded-lg transition-all"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="p-6">
                    <h4 className="text-sm font-bold text-gray-500 mb-2 uppercase tracking-wider">{draft.newsItem.sourceName}</h4>
                    <h3 className="text-lg font-bold text-gray-900 mb-4">{draft.newsItem.title}</h3>
                    
                    <div className="bg-gray-50 p-4 rounded-xl border border-gray-200 mb-4 whitespace-pre-wrap text-sm text-gray-800 leading-relaxed">
                      {draft.text}
                    </div>

                    {draft.imageUrl && (
                      <div className="rounded-xl overflow-hidden border border-gray-200 mb-4 relative group">
                        <Image 
                          src={draft.imageUrl} 
                          alt="Draft illustration" 
                          width={800}
                          height={800}
                          referrerPolicy="no-referrer"
                          className="w-full h-auto" 
                        />
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100">
                          <button 
                            onClick={() => copyImageToClipboard(draft.imageUrl!)}
                            className="bg-white text-gray-900 px-3 py-1.5 rounded-lg text-xs font-bold shadow-lg flex items-center gap-1.5 hover:bg-gray-50"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            Copy Image
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-4 border-t border-gray-100">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-gray-400">{draft.text.length} chars</span>
                      </div>
                      <button
                        onClick={() => copyToClipboard(draft.text, draft.newsItem.url)}
                        className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium transition-all shadow-sm"
                      >
                        {copiedStates[draft.newsItem.url] ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        {copiedStates[draft.newsItem.url] ? 'Copied' : 'Copy Text'}
                      </button>
                    </div>
                  </div>
                </motion.div>
              ))
            )}
          </div>
        )}
        {/* Calendar View */}
        {viewMode === 'calendar' && (
          <div className="space-y-8">
            {Object.keys(scheduledPosts).length === 0 ? (
              <div className="text-center py-20 bg-white rounded-2xl border border-gray-200 border-dashed">
                <Calendar className="w-12 h-12 text-gray-300 mx-auto mb-4" />
                <h3 className="text-lg font-medium text-gray-900">No posts scheduled yet</h3>
                <p className="text-gray-500">Schedule a post from the news feed to see it here.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-6">
                {Object.values(scheduledPosts)
                  .sort((a, b) => new Date(a.scheduledDate!).getTime() - new Date(b.scheduledDate!).getTime())
                  .map((post, idx) => (
                    <motion.div 
                      key={post.newsItem!.url}
                      initial={{ opacity: 0, x: -20 }}
                      animate={{ opacity: 1, x: 0 }}
                      className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden flex flex-col md:flex-row"
                    >
                      <div className="md:w-64 bg-gray-50 p-6 border-b md:border-b-0 md:border-r border-gray-100 flex flex-col justify-center items-center text-center">
                        <div className="bg-blue-600 text-white p-3 rounded-full mb-3">
                          <Calendar className="w-6 h-6" />
                        </div>
                        <div className="text-lg font-bold text-gray-900">
                          {new Date(post.scheduledDate!).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                        </div>
                        <div className="text-sm font-medium text-blue-600">
                          {new Date(post.scheduledDate!).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                        <div className="mt-4 text-xs font-bold text-gray-400 uppercase tracking-widest">
                          Scheduled
                        </div>
                      </div>
                      <div className="flex-grow p-6 flex flex-col md:flex-row gap-6">
                        <div className="flex-grow">
                          <div className="flex items-center gap-2 mb-2">
                            <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 text-[10px] font-bold rounded uppercase">
                              {post.newsItem!.sourceName}
                            </span>
                          </div>
                          <h3 className="text-lg font-bold text-gray-900 mb-3">{post.newsItem!.title}</h3>
                          <p className="text-sm text-gray-600 line-clamp-3 mb-4">{post.text}</p>
                          
                          <div className="mb-4 p-4 bg-gray-50 rounded-xl border border-gray-200">
                            <label className="text-[10px] font-bold text-gray-400 uppercase mb-2 block">Edit Schedule</label>
                            <div className="flex gap-2">
                              <input 
                                type="datetime-local" 
                                className="text-sm border border-gray-300 rounded-md px-2 py-1.5 focus:ring-2 focus:ring-blue-500 outline-none flex-grow"
                                value={post.scheduledDate || ''}
                                onChange={(e) => {
                                  const newDate = e.target.value;
                                  setScheduledPosts(prev => ({
                                    ...prev,
                                    [post.newsItem!.url]: { ...post, scheduledDate: newDate }
                                  }));
                                  setSuccessMessage("Schedule updated.");
                                  setTimeout(() => setSuccessMessage(null), 2000);
                                }}
                              />
                            </div>
                          </div>

                          <div className="flex items-center gap-4">
                            <button
                              onClick={() => copyToClipboard(post.text, post.newsItem!.url)}
                              className="text-gray-500 hover:text-blue-600 flex items-center gap-1.5 text-xs font-bold transition-colors"
                            >
                              {copiedStates[post.newsItem!.url] ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                              {copiedStates[post.newsItem!.url] ? 'Copied' : 'Copy Text'}
                            </button>
                            <button
                              onClick={() => {
                                setScheduledPosts(prev => {
                                  const next = { ...prev };
                                  delete next[post.newsItem!.url];
                                  return next;
                                });
                                setSuccessMessage("Post unscheduled successfully.");
                                setTimeout(() => setSuccessMessage(null), 3000);
                              }}
                              className="text-red-500 hover:text-red-700 flex items-center gap-1.5 text-xs font-bold transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Unschedule
                            </button>
                          </div>
                        </div>
                        {post.imageUrl && (
                          <div className="md:w-48 h-32 rounded-xl overflow-hidden border border-gray-200 shrink-0 relative group">
                            <Image 
                              src={post.imageUrl} 
                              alt="Scheduled post" 
                              fill
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover" 
                            />
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                              <button 
                                onClick={() => copyImageToClipboard(post.imageUrl!)}
                                className="bg-white text-gray-900 px-2 py-1 rounded-md text-[10px] font-bold shadow-lg flex items-center gap-1 hover:bg-gray-50"
                              >
                                <Copy className="w-3 h-3" />
                                Copy
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Preview Modal */}
      <AnimatePresence>
        {previewItem && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col"
            >
              <div className="p-6 border-b border-gray-100 flex items-center justify-between">
                <h3 className="text-lg font-bold text-gray-900">Post Preview</h3>
                <button 
                  onClick={() => setPreviewItem(null)}
                  className="p-2 hover:bg-gray-100 rounded-full transition-colors"
                >
                  <Trash2 className="w-5 h-5 text-gray-400" />
                </button>
              </div>
              <div className="p-6 overflow-y-auto space-y-6">
                <div className="space-y-2">
                  <span className="text-xs font-bold text-blue-600 uppercase tracking-widest">Article Context</span>
                  <h4 className="text-xl font-bold text-gray-900">{previewItem.title}</h4>
                  <p className="text-sm text-gray-500">{previewItem.summary}</p>
                </div>
                <div className="bg-gray-50 p-6 rounded-2xl border border-gray-200 border-dashed text-center space-y-4">
                  <div className="bg-blue-100 w-12 h-12 rounded-full flex items-center justify-center mx-auto text-blue-600">
                    <Facebook className="w-6 h-6" />
                  </div>
                  <div>
                    <h5 className="font-bold text-gray-900">Ready to generate?</h5>
                    <p className="text-sm text-gray-500">This will create a tailored Thai Facebook post and a matching AI illustration.</p>
                  </div>
                  <button 
                    onClick={() => {
                      generatePost(previewItem);
                      setPreviewItem(null);
                    }}
                    className="bg-blue-600 text-white px-8 py-3 rounded-xl font-bold hover:bg-blue-700 transition-all shadow-lg shadow-blue-200"
                  >
                    Generate Now
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Settings Modal */}
      <AnimatePresence>
        {isSettingsOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col"
            >
              <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-gray-50">
                <div className="flex items-center gap-2">
                  <RefreshCw className="w-5 h-5 text-blue-600" />
                  <h3 className="text-lg font-bold text-gray-900">Automation Settings</h3>
                </div>
                <button 
                  onClick={() => setIsSettingsOpen(false)}
                  className="p-2 hover:bg-gray-200 rounded-full transition-colors"
                >
                  <Trash2 className="w-5 h-5 text-gray-400" />
                </button>
              </div>
              
              <div className="p-6 overflow-y-auto space-y-8">
                {/* Facebook Integration */}
                <section className="space-y-4">
                  <h4 className="text-sm font-bold text-gray-400 uppercase tracking-widest">Facebook Integration</h4>
                  <div className="grid grid-cols-1 gap-4">
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-gray-700">Page Access Token</label>
                      <input 
                        type="password"
                        placeholder="EAAb..."
                        className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500"
                        value={fbSettings.token}
                        onChange={(e) => setFbSettings(prev => ({ ...prev, token: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-bold text-gray-700">Page ID</label>
                      <input 
                        type="text"
                        placeholder="123456789..."
                        className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500"
                        value={fbSettings.pageId}
                        onChange={(e) => setFbSettings(prev => ({ ...prev, pageId: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div className="bg-blue-50 p-4 rounded-xl border border-blue-100">
                    <h5 className="text-xs font-bold text-blue-800 mb-2 flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5" /> How to find your Token & Page ID?
                    </h5>
                    <ol className="text-xs text-blue-700 space-y-1 list-decimal ml-4">
                      <li>Go to <a href="https://developers.facebook.com" target="_blank" className="underline">Meta for Developers</a>.</li>
                      <li>Create an App and add &quot;Facebook Login for Business&quot;.</li>
                      <li>Use the &quot;Graph API Explorer&quot; to generate a <strong>Page Access Token</strong>.</li>
                      <li>Select your Page to get its <strong>Page ID</strong>.</li>
                      <li>Ensure your token has <code>pages_manage_posts</code> and <code>pages_read_engagement</code> permissions.</li>
                    </ol>
                  </div>
                </section>

                {/* Automation Config */}
                <section className="space-y-6">
                  <h4 className="text-sm font-bold text-gray-400 uppercase tracking-widest">Automation Configuration</h4>
                  
                  <div className="flex items-center justify-between p-4 bg-gray-50 rounded-xl border border-gray-200">
                    <div>
                      <h5 className="text-sm font-bold text-gray-900">Auto-Fetch News</h5>
                      <p className="text-xs text-gray-500">Automatically pull latest news at regular intervals.</p>
                    </div>
                    <button
                      onClick={() => setFbSettings(prev => ({ ...prev, autoFetch: !prev.autoFetch }))}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        fbSettings.autoFetch ? 'bg-blue-600' : 'bg-gray-200'
                      }`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        fbSettings.autoFetch ? 'translate-x-6' : 'translate-x-1'
                      }`} />
                    </button>
                  </div>

                  {fbSettings.autoFetch && (
                    <div className="px-4 space-y-2">
                      <label className="text-xs font-bold text-gray-700">Fetch Interval (Minutes)</label>
                      <input 
                        type="number"
                        min="5"
                        className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500"
                        value={fbSettings.fetchInterval}
                        onChange={(e) => setFbSettings(prev => ({ ...prev, fetchInterval: parseInt(e.target.value) || 60 }))}
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between p-4 bg-gray-50 rounded-xl border border-gray-200">
                    <div>
                      <h5 className="text-sm font-bold text-gray-900">Auto-Post to Facebook</h5>
                      <p className="text-xs text-gray-500">Post generated content to your page automatically.</p>
                    </div>
                    <button
                      onClick={() => setFbSettings(prev => ({ ...prev, autoPost: !prev.autoPost }))}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        fbSettings.autoPost ? 'bg-blue-600' : 'bg-gray-200'
                      }`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        fbSettings.autoPost ? 'translate-x-6' : 'translate-x-1'
                      }`} />
                    </button>
                  </div>

                  {fbSettings.autoPost && (
                    <div className="px-4 space-y-2">
                      <label className="text-xs font-bold text-gray-700">Delay Between Posts (Minutes)</label>
                      <input 
                        type="number"
                        min="1"
                        className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500"
                        value={fbSettings.postDelay}
                        onChange={(e) => setFbSettings(prev => ({ ...prev, postDelay: parseInt(e.target.value) || 15 }))}
                      />
                    </div>
                  )}
                </section>
              </div>

              <div className="p-6 border-t border-gray-100 bg-gray-50">
                <button 
                  onClick={() => setIsSettingsOpen(false)}
                  className="w-full bg-gray-900 text-white py-3 rounded-xl font-bold hover:bg-gray-800 transition-all"
                >
                  Save & Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
