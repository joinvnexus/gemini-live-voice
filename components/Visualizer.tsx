import React, { useEffect, useRef } from 'react';

interface VisualizerProps {
  volume: number; // 0 to 1
  active: boolean;
}

const Visualizer: React.FC<VisualizerProps> = ({ volume, active }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let time = 0;
    const baseRadius = 50;

    const render = () => {
      time += 0.05;
      
      // Clear canvas
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      
      if (!active) {
         // Idle pulsing state
         ctx.beginPath();
         ctx.arc(canvas.width / 2, canvas.height / 2, baseRadius, 0, Math.PI * 2);
         ctx.fillStyle = 'rgba(147, 51, 234, 0.2)'; // Purple
         ctx.fill();
         ctx.strokeStyle = 'rgba(147, 51, 234, 0.5)';
         ctx.lineWidth = 2;
         ctx.stroke();
         return;
      }

      const centerX = canvas.width / 2;
      const centerY = canvas.height / 2;
      
      // Dynamic pulsing based on volume
      // Smooth the volume visual
      const dynamicRadius = baseRadius + (volume * 80); 

      // Glow effect
      const gradient = ctx.createRadialGradient(centerX, centerY, baseRadius * 0.5, centerX, centerY, dynamicRadius * 1.5);
      gradient.addColorStop(0, 'rgba(59, 130, 246, 0.8)'); // Blue core
      gradient.addColorStop(0.6, 'rgba(147, 51, 234, 0.4)'); // Purple mid
      gradient.addColorStop(1, 'rgba(147, 51, 234, 0)'); // Transparent edge

      ctx.beginPath();
      ctx.arc(centerX, centerY, dynamicRadius, 0, Math.PI * 2);
      ctx.fillStyle = gradient;
      ctx.fill();

      // Inner circles
      ctx.beginPath();
      ctx.arc(centerX, centerY, dynamicRadius * 0.7, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 1;
      ctx.stroke();
      
      animationRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [volume, active]);

  return (
    <canvas 
      ref={canvasRef} 
      width={400} 
      height={400} 
      className="w-full max-w-[300px] h-[300px] mx-auto"
    />
  );
};

export default Visualizer;