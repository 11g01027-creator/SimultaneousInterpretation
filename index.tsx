import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import { GoogleGenAI } from "@google/genai";

// TypeScript type definitions for the Web Speech API
interface SpeechRecognitionErrorEvent extends Event {
  readonly error: string;
  readonly message: string;
}

interface SpeechRecognitionAlternative {
  readonly transcript: string;
  readonly confidence: number;
}

interface SpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
}

interface SpeechRecognitionResultList {
  readonly length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}

interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
}

interface SpeechRecognitionStatic {
  new (): SpeechRecognition;
}

declare global {
  interface Window {
    SpeechRecognition: SpeechRecognitionStatic;
    webkitSpeechRecognition: SpeechRecognitionStatic;
  }
}

const API_KEY = process.env.API_KEY;
if (!API_KEY) {
  throw new Error("API_KEY environment variable not set");
}
const ai = new GoogleGenAI({ apiKey: API_KEY });

const LANGUAGES = [
  { code: 'ja-JP', name: '日本語', geminiName: 'Japanese' },
  { code: 'en-US', name: 'English', geminiName: 'English' },
  { code: 'es-ES', name: 'Español', geminiName: 'Spanish' },
  { code: 'fr-FR', name: 'Français', geminiName: 'French' },
  { code: 'de-DE', name: 'Deutsch', geminiName: 'German' },
  { code: 'ko-KR', name: '한국어', geminiName: 'Korean' },
  { code: 'zh-CN', name: '中文 (简体)', geminiName: 'Simplified Chinese' },
  { code: 'hi-IN', name: 'हिन्दी', geminiName: 'Hindi' },
  { code: 'it-IT', name: 'Italiano', geminiName: 'Italian' },
  { code: 'pt-BR', name: 'Português', geminiName: 'Portuguese' },
];

const MicIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zM17.3 11c0 3-2.54 5.1-5.3 5.1S6.7 14 6.7 11H5c0 3.41 2.72 6.23 6 6.72V21h2v-3.28c3.28-.49 6-3.31 6-6.72h-1.7z"></path></svg>
);

const StopIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M6 6h12v12H6z"></path></svg>
);

const ReplayIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M7 6v12l10-6z"></path></svg>
);

const Avatar = ({ isSpeaking }: { isSpeaking: boolean }) => (
  <div className="avatar-container">
    <svg className="avatar-svg" viewBox="0 0 100 100" aria-hidden="true">
      <g>
        <circle cx="50" cy="50" r="45" fill="var(--primary-color)" />
        <circle cx="35" cy="45" r="5" fill="white" />
        <circle cx="65" cy="45" r="5" fill="white" />
        <circle cx="35" cy="45" r="2.5" fill="#1a1a1a" />
        <circle cx="65" cy="45" r="2.5" fill="#1a1a1a" />
        <path
          className={`mouth ${isSpeaking ? 'speaking' : ''}`}
          d="M 40 70 Q 50 70 60 70"
          stroke="white"
          strokeWidth="4"
          fill="none"
          strokeLinecap="round"
        />
      </g>
    </svg>
  </div>
);

const App = () => {
  const [sourceLang, setSourceLang] = useState('ja-JP');
  const [targetLang, setTargetLang] = useState('en-US');
  const [isListening, setIsListening] = useState(false);
  const [status, setStatus] = useState('マイクボタンを押して開始');
  const [error, setError] = useState('');
  const [finalTranscript, setFinalTranscript] = useState('');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);

  const recognitionRef = useRef<SpeechRecognition | null>(null);

  // Refs for debouncing translation requests to avoid rate limiting.
  const translationBufferRef = useRef('');
  const debounceTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const translateAndSpeak = useCallback(async (textToTranslate: string) => {
    if (!textToTranslate.trim()) return;

    setStatus('翻訳中...');
    const sourceLangName = LANGUAGES.find(l => l.code === sourceLang)?.geminiName;
    const targetLangName = LANGUAGES.find(l => l.code === targetLang)?.geminiName;

    try {
      const prompt = `Translate the following text from ${sourceLangName} to ${targetLangName}. Only return the translated text, without any additional explanation or phrases like "Here is the translation:":\n\n"${textToTranslate}"`;
      
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: prompt,
      });

      const translatedSegment = response.text.trim();
      
      setTranslatedText(prev => (prev ? prev + '\n' + translatedSegment : translatedSegment));

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(translatedSegment);
      utterance.lang = targetLang;
      utterance.onstart = () => {
        setStatus('発話中...');
        setIsSpeaking(true);
      };
      utterance.onend = () => {
        setIsSpeaking(false);
        if (isListening) {
          setStatus('認識中...');
        } else {
          setStatus('マイクボタンを押して開始');
        }
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
        console.error("Speech synthesis error");
      };
      window.speechSynthesis.speak(utterance);

    } catch (err) {
      console.error("Translation or TTS Error:", err);
      let errorMessage = '翻訳または音声合成中にエラーが発生しました';
      if (err instanceof Error) {
        if (err.message && err.message.includes("RESOURCE_EXHAUSTED")) {
            errorMessage = "APIの利用上限に達しました。時間をおいてもう一度お試しください。";
        } else {
            errorMessage = `翻訳エラー: ${err.message}`;
        }
      }
      setError(errorMessage);
      setStatus('エラーが発生しました');
    }
  }, [sourceLang, targetLang, isListening]);
  
  // Setup recognition object once on mount
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError('お使いのブラウザは音声認識をサポートしていません。');
      setStatus('非対応ブラウザ');
      return;
    }

    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setStatus('認識中...');
    };

    recognition.onerror = (event) => {
        if (event.error === 'not-allowed') {
            setError('マイクへのアクセスが許可されていません。');
        } else if (event.error !== 'no-speech') {
             setError(`音声認識エラー: ${event.error}`);
        }
        setIsListening(false);
        setStatus('エラー');
    };
    
    return () => {
        if(recognitionRef.current) {
            recognitionRef.current.onstart = null;
            recognitionRef.current.onresult = null;
            recognitionRef.current.onerror = null;
            recognitionRef.current.onend = null;
            recognitionRef.current.stop();
        }
        if (debounceTimeoutRef.current) {
            clearTimeout(debounceTimeoutRef.current);
        }
    };
  }, []);

  // Attach the onresult and onend handlers in an effect that depends on the translator function
  useEffect(() => {
    const recognition = recognitionRef.current;
    if (!recognition) return;

    recognition.onresult = (event) => {
        let final = '';
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
            if (event.results[i].isFinal) {
              final += event.results[i][0].transcript;
            } else {
              interim += event.results[i][0].transcript;
            }
        }
        setInterimTranscript(interim);
        if (final.trim()) {
            const finalText = final.trim() + '\n';
            setFinalTranscript(prev => prev + finalText);
            translationBufferRef.current += finalText;

            if (debounceTimeoutRef.current) {
                clearTimeout(debounceTimeoutRef.current);
            }

            debounceTimeoutRef.current = setTimeout(() => {
                const textToTranslate = translationBufferRef.current.trim();
                if (textToTranslate) {
                    translateAndSpeak(textToTranslate);
                    translationBufferRef.current = '';
                }
            }, 1500); // Wait 1.5 seconds after the last word to translate
        }
    };

    recognition.onend = () => {
        setIsListening(false);
        setStatus('マイクボタンを押して開始');
        if (debounceTimeoutRef.current) {
            clearTimeout(debounceTimeoutRef.current);
        }
        // Flush any remaining text in the buffer for translation
        const textToTranslate = translationBufferRef.current.trim();
        if (textToTranslate) {
            translateAndSpeak(textToTranslate);
            translationBufferRef.current = '';
        }
    };
  }, [translateAndSpeak]);

  const handleToggleListen = () => {
    const recognition = recognitionRef.current;
    if (!recognition) return;

    if (isListening) {
      recognition.stop(); // onend handler will take care of flushing the buffer
    } else {
      translationBufferRef.current = '';
      if (debounceTimeoutRef.current) {
          clearTimeout(debounceTimeoutRef.current);
      }
      setFinalTranscript('');
      setInterimTranscript('');
      setTranslatedText('');
      setError('');
      window.speechSynthesis.cancel();
      recognition.lang = sourceLang;
      try {
        recognition.start();
        setIsListening(true);
      } catch (err) {
        console.error("Recognition start error:", err);
        setError("音声認識を開始できませんでした。");
      }
    }
  };

  const handleReplay = () => {
    if (!translatedText || window.speechSynthesis.speaking) return;
    const utterance = new SpeechSynthesisUtterance(translatedText);
    utterance.lang = targetLang;
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utterance);
  };

  return (
    <div className="app-container">
      <header>
        <h1>リアルタイム同時通訳</h1>
      </header>

      <div className="controls-panel">
        <div className="language-selector">
          <label htmlFor="source-lang">翻訳元</label>
          <select id="source-lang" value={sourceLang} onChange={e => setSourceLang(e.target.value)} disabled={isListening}>
            {LANGUAGES.map(lang => <option key={lang.code} value={lang.code}>{lang.name}</option>)}
          </select>
        </div>
        
        <div className="main-controls">
            <button className={`mic-button ${isListening ? 'listening' : ''}`} onClick={handleToggleListen} aria-label={isListening ? 'Stop Listening' : 'Start Listening'}>
                {isListening ? <StopIcon /> : <MicIcon />}
            </button>
        </div>

        <div className="language-selector">
          <label htmlFor="target-lang">翻訳先</label>
          <select id="target-lang" value={targetLang} onChange={e => setTargetLang(e.target.value)} disabled={isListening}>
            {LANGUAGES.map(lang => <option key={lang.code} value={lang.code}>{lang.name}</option>)}
          </select>
        </div>
      </div>

      <main className="translation-panels">
        <section className="panel" aria-live="polite" aria-atomic="true">
          <div className="panel-header">
            <h2>{LANGUAGES.find(l => l.code === sourceLang)?.name}</h2>
          </div>
          <div className="panel-content">
            {finalTranscript}
            <span className="interim-transcript">{interimTranscript}</span>
          </div>
        </section>
        <section className="panel" aria-live="polite" aria-atomic="true">
          <Avatar isSpeaking={isSpeaking} />
          <div className="panel-header">
            <h2>{LANGUAGES.find(l => l.code === targetLang)?.name}</h2>
            <button onClick={handleReplay} className="replay-button" aria-label="再生" disabled={!translatedText || window.speechSynthesis.speaking}>
              <ReplayIcon />
            </button>
          </div>
          <div className="panel-content">
            {translatedText}
          </div>
        </section>
      </main>

      <footer className="status-bar">
        {error ? <p className="error-message">{error}</p> : <p>{status}</p>}
      </footer>
    </div>
  );
};

const container = document.getElementById('root');
const root = createRoot(container!);
root.render(<App />);