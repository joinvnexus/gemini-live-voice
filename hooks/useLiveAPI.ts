import { useState, useRef, useCallback, useEffect } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { ConnectionState, TranscriptItem } from '../types';
import { createBlob, decode, decodeAudioData } from '../utils/audioUtils';

const MODEL_NAME = 'gemini-2.5-flash-native-audio-preview-09-2025';

export const useLiveAPI = () => {
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.DISCONNECTED);
  const [transcripts, setTranscripts] = useState<TranscriptItem[]>([]);
  const [volume, setVolume] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Refs for audio context and state to avoid stale closures in callbacks
  const inputAudioContextRef = useRef<AudioContext | null>(null);
  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  
  // Audio playback queue management
  const nextStartTimeRef = useRef<number>(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  
  // Transcription accumulation
  const currentInputTranscriptionRef = useRef('');
  const currentOutputTranscriptionRef = useRef('');
  
  // Session
  const sessionRef = useRef<any>(null); // We hold the promise or session object here if needed, but primarily use sessionPromise in closure

  const disconnect = useCallback(() => {
    // 1. Close session if possible (the SDK doesn't expose a clean .close() on the promise result easily for all cases, 
    // but usually we just stop sending data and close audio contexts)
    // In a real app we might signal 'end' or close the socket.
    // For now, we clean up the audio side which effectively ends the session interaction.
    
    if (sessionRef.current) {
        // Attempt to close if the API exposes it, otherwise just nullify
        try {
             sessionRef.current.close?.(); 
        } catch (e) {
            console.warn("Could not close session explicitly", e);
        }
        sessionRef.current = null;
    }

    // 2. Stop microphone
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach(track => track.stop());
      mediaStreamRef.current = null;
    }

    // 3. Close AudioContexts
    if (inputAudioContextRef.current) {
      inputAudioContextRef.current.close();
      inputAudioContextRef.current = null;
    }
    if (outputAudioContextRef.current) {
      outputAudioContextRef.current.close();
      outputAudioContextRef.current = null;
    }

    // 4. Cleanup nodes
    if (scriptProcessorRef.current) {
      scriptProcessorRef.current.disconnect();
      scriptProcessorRef.current = null;
    }
    if (sourceNodeRef.current) {
      sourceNodeRef.current.disconnect();
      sourceNodeRef.current = null;
    }

    // 5. Clear scheduled sources
    sourcesRef.current.forEach(source => {
        try { source.stop(); } catch (e) {}
    });
    sourcesRef.current.clear();

    setConnectionState(ConnectionState.DISCONNECTED);
    setVolume(0);
    nextStartTimeRef.current = 0;
  }, []);

  const connect = useCallback(async () => {
    setConnectionState(ConnectionState.CONNECTING);
    setError(null);

    try {
      // Initialize Audio Contexts
      // Input: 16kHz for Gemini
      const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      const inputCtx = new AudioContext({ sampleRate: 16000 });
      // Output: 24kHz for Gemini
      const outputCtx = new AudioContext({ sampleRate: 24000 });

      inputAudioContextRef.current = inputCtx;
      outputAudioContextRef.current = outputCtx;
      nextStartTimeRef.current = 0;

      // Get Microphone Stream
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      
      const config = {
        model: MODEL_NAME,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
          },
          // Enable transcription by passing empty objects. Do not pass a model name here.
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          systemInstruction: "You are a helpful, witty, and concise AI assistant. You love to chat.",
        },
      };

      const sessionPromise = ai.live.connect({
        ...config,
        callbacks: {
          onopen: () => {
            setConnectionState(ConnectionState.CONNECTED);
            
            // Setup Audio Processing
            const source = inputCtx.createMediaStreamSource(stream);
            sourceNodeRef.current = source;
            
            // Note: ScriptProcessor is deprecated but reliable for this specific raw PCM streaming use case in pure JS/TS
            // without AudioWorklet module loading complexity in a single-file react example.
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            scriptProcessorRef.current = processor;

            processor.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              
              // Simple volume calculation for UI
              let sum = 0;
              for (let i = 0; i < inputData.length; i++) {
                sum += inputData[i] * inputData[i];
              }
              const rms = Math.sqrt(sum / inputData.length);
              setVolume(Math.min(1, rms * 5)); // Boost slightly for visibility

              const pcmBlob = createBlob(inputData);
              sessionPromise.then((session) => {
                session.sendRealtimeInput({ media: pcmBlob });
              });
            };

            source.connect(processor);
            processor.connect(inputCtx.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
             // Handle Transcriptions
             if (message.serverContent?.outputTranscription) {
                 currentOutputTranscriptionRef.current += message.serverContent.outputTranscription.text;
             }
             if (message.serverContent?.inputTranscription) {
                 currentInputTranscriptionRef.current += message.serverContent.inputTranscription.text;
             }
             
             if (message.serverContent?.turnComplete) {
                 const userText = currentInputTranscriptionRef.current;
                 const modelText = currentOutputTranscriptionRef.current;
                 
                 if (userText || modelText) {
                    setTranscripts(prev => [
                        ...prev, 
                        ...(userText ? [{
                            id: Date.now() + '-user',
                            sender: 'user' as const,
                            text: userText,
                            timestamp: new Date()
                        }] : []),
                         ...(modelText ? [{
                            id: Date.now() + '-model',
                            sender: 'model' as const,
                            text: modelText,
                            timestamp: new Date()
                        }] : [])
                    ]);
                 }
                 
                 currentInputTranscriptionRef.current = '';
                 currentOutputTranscriptionRef.current = '';
             }

             // Handle Audio Output
             const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
             if (base64Audio && outputCtx) {
                 try {
                     const audioBuffer = await decodeAudioData(
                         decode(base64Audio),
                         outputCtx,
                         24000,
                         1
                     );
                     
                     // Ensure gapless playback
                     nextStartTimeRef.current = Math.max(
                         nextStartTimeRef.current,
                         outputCtx.currentTime
                     );
                     
                     const source = outputCtx.createBufferSource();
                     source.buffer = audioBuffer;
                     source.connect(outputCtx.destination);
                     
                     source.start(nextStartTimeRef.current);
                     nextStartTimeRef.current += audioBuffer.duration;
                     
                     sourcesRef.current.add(source);
                     source.onended = () => {
                         sourcesRef.current.delete(source);
                     };
                 } catch (err) {
                     console.error("Error decoding audio:", err);
                 }
             }

             // Handle Interruption
             if (message.serverContent?.interrupted) {
                 sourcesRef.current.forEach(s => s.stop());
                 sourcesRef.current.clear();
                 nextStartTimeRef.current = 0;
                 // Also clear transcription buffers on interrupt if desirable
                 currentOutputTranscriptionRef.current = ''; 
             }
          },
          onclose: () => {
              if (connectionState === ConnectionState.CONNECTED) {
                  disconnect();
              }
          },
          onerror: (err) => {
              console.error("Session error:", err);
              setError("Connection error occurred.");
              disconnect();
          }
        }
      });
      
      // Store the session promise to handle 'sendRealtimeInput'
      sessionRef.current = await sessionPromise;

    } catch (e: any) {
      console.error(e);
      setError(e.message || "Failed to connect");
      setConnectionState(ConnectionState.ERROR);
      disconnect(); // Cleanup
    }
  }, [connectionState, disconnect]);

  // Cleanup on unmount
  useEffect(() => {
      return () => {
          disconnect();
      }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    connect,
    disconnect,
    connectionState,
    transcripts,
    volume,
    error
  };
};