import React, { useRef, useEffect } from 'react';
import { Mic, MicOff, AlertCircle, Sparkles, MessageSquare } from 'lucide-react';
import { useLiveAPI } from './hooks/useLiveAPI';
import Visualizer from './components/Visualizer';
import { ConnectionState } from './types';

const App: React.FC = () => {
  const { connect, disconnect, connectionState, transcripts, volume, error } = useLiveAPI();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const isConnected = connectionState === ConnectionState.CONNECTED;
  const isConnecting = connectionState === ConnectionState.CONNECTING;

  useEffect(() => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [transcripts]);

  const handleToggleConnect = () => {
    if (isConnected) {
      disconnect();
    } else {
      connect();
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 relative overflow-hidden">
      {/* Background Ambience */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[50%] h-[50%] bg-purple-900/20 rounded-full blur-[120px]" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-blue-900/20 rounded-full blur-[120px]" />
      </div>

      <div className="z-10 w-full max-w-4xl grid grid-cols-1 md:grid-cols-2 gap-8 h-[80vh]">
        
        {/* Left Panel: Visual & Controls */}
        <div className="flex flex-col items-center justify-center space-y-8 p-8 bg-slate-900/50 backdrop-blur-xl rounded-3xl border border-slate-800 shadow-2xl">
          <div className="text-center space-y-2">
             <div className="inline-flex items-center space-x-2 bg-slate-800/50 px-3 py-1 rounded-full border border-slate-700/50">
               <Sparkles className="w-4 h-4 text-purple-400" />
               <span className="text-sm font-medium text-slate-300">Gemini 2.5 Live</span>
             </div>
             <h1 className="text-3xl font-bold text-white tracking-tight">Real-time Voice</h1>
             <p className="text-slate-400">Talk naturally with the AI.</p>
          </div>

          <div className="relative w-full flex items-center justify-center h-64">
            <Visualizer volume={volume} active={isConnected} />
            
            {/* Connection Status Overlay */}
            {!isConnected && !isConnecting && (
                <div className="absolute inset-0 flex items-center justify-center">
                    <span className="text-slate-500 text-sm">Tap mic to start</span>
                </div>
            )}
          </div>

          {error && (
            <div className="flex items-center space-x-2 text-red-400 bg-red-950/30 px-4 py-2 rounded-lg border border-red-900/50">
              <AlertCircle className="w-4 h-4" />
              <span className="text-sm">{error}</span>
            </div>
          )}

          <button
            onClick={handleToggleConnect}
            disabled={isConnecting}
            className={`
              relative group flex items-center justify-center w-20 h-20 rounded-full transition-all duration-300 shadow-xl
              ${isConnected 
                ? 'bg-red-500/10 hover:bg-red-500/20 text-red-500 border border-red-500/50' 
                : 'bg-indigo-600 hover:bg-indigo-500 text-white border border-indigo-500'
              }
              ${isConnecting ? 'opacity-50 cursor-wait' : ''}
            `}
          >
            {isConnecting ? (
               <div className="w-8 h-8 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : isConnected ? (
              <MicOff className="w-8 h-8" />
            ) : (
              <Mic className="w-8 h-8" />
            )}
            
            {/* Ripple Effect when speaking */}
            {isConnected && volume > 0.1 && (
                <div className="absolute inset-0 rounded-full border border-red-500/30 animate-ping" />
            )}
          </button>
        </div>

        {/* Right Panel: Transcript */}
        <div className="flex flex-col bg-slate-900/50 backdrop-blur-xl rounded-3xl border border-slate-800 shadow-2xl overflow-hidden">
          <div className="p-4 border-b border-slate-800 flex items-center space-x-2 bg-slate-900/80">
            <MessageSquare className="w-5 h-5 text-slate-400" />
            <span className="font-semibold text-slate-200">Transcript</span>
          </div>
          
          <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-hide">
            {transcripts.length === 0 ? (
              <div className="h-full flex items-center justify-center text-slate-600 italic">
                Conversation will appear here...
              </div>
            ) : (
              transcripts.map((item) => (
                <div 
                  key={item.id} 
                  className={`flex flex-col ${item.sender === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div className={`
                    max-w-[85%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed
                    ${item.sender === 'user' 
                      ? 'bg-indigo-600/20 text-indigo-100 border border-indigo-500/30 rounded-br-none' 
                      : 'bg-slate-800 text-slate-200 border border-slate-700 rounded-bl-none'
                    }
                  `}>
                    {item.text}
                  </div>
                  <span className="text-[10px] text-slate-600 mt-1 px-1">
                    {item.sender === 'user' ? 'You' : 'Gemini'}
                  </span>
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>
      </div>
    </div>
  );
};

export default App;