import { useEffect, useRef, useState, forwardRef, useImperativeHandle } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const TEXTURE_WIDTH = 2048;
const TEXTURE_HEIGHT = 2048;

class DraggableImage {
  constructor(img, textureResolution) {
    this.img = img;
    this.width = textureResolution * 0.4;
    this.height = (this.width / img.width) * img.height;
    
    // Center initially
    this.x = (textureResolution - this.width) / 2;
    this.y = (textureResolution - this.height) / 2;
    
    this.rotation = 0;
    this.opacity = 1;
  }

  draw(ctx, scale, isSelected) {
    ctx.save();
    ctx.globalAlpha = this.opacity;

    const scaledX = this.x / scale;
    const scaledY = this.y / scale;
    const scaledW = this.width / scale;
    const scaledH = this.height / scale;

    ctx.translate(scaledX + scaledW / 2, scaledY + scaledH / 2);
    ctx.rotate(this.rotation);

    ctx.drawImage(this.img, -scaledW / 2, -scaledH / 2, scaledW, scaledH);
    ctx.restore();

    if (isSelected) {
      this.drawOutline(ctx, scale);
    }
  }

  drawOutline(ctx, scale) {
    ctx.save();
    const scaledX = this.x / scale;
    const scaledY = this.y / scale;
    const scaledW = this.width / scale;
    const scaledH = this.height / scale;

    ctx.translate(scaledX + scaledW / 2, scaledY + scaledH / 2);
    ctx.rotate(this.rotation);

    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 2;
    ctx.strokeRect(-scaledW / 2, -scaledH / 2, scaledW, scaledH);

    // handles
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 2.5;

    const corners = [
      [-scaledW / 2, -scaledH / 2],
      [scaledW / 2, -scaledH / 2],
      [scaledW / 2, scaledH / 2],
      [-scaledW / 2, scaledH / 2]
    ];

    corners.forEach(c => {
      ctx.beginPath();
      ctx.arc(c[0], c[1], 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // rotation handle
    ctx.beginPath();
    ctx.moveTo(0, -scaledH / 2);
    ctx.lineTo(0, -scaledH / 2 - 20);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, -scaledH / 2 - 20, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  contains(mx, my, scale) {
    const scaledX = this.x / scale;
    const scaledY = this.y / scale;
    const scaledW = this.width / scale;
    const scaledH = this.height / scale;
    
    const cx = scaledX + scaledW / 2;
    const cy = scaledY + scaledH / 2;
    
    const dx = mx - cx;
    const dy = my - cy;
    
    const cos = Math.cos(-this.rotation);
    const sin = Math.sin(-this.rotation);
    
    const rx = dx * cos - dy * sin;
    const ry = dx * sin + dy * cos;
    
    return (
      rx >= -scaledW/2 && rx <= scaledW/2 &&
      ry >= -scaledH/2 && ry <= scaledH/2
    );
  }

  resizeHandleContains(mx, my, scale) {
    const scaledX = this.x / scale;
    const scaledY = this.y / scale;
    const scaledW = this.width / scale;
    const scaledH = this.height / scale;
    
    const cx = scaledX + scaledW / 2;
    const cy = scaledY + scaledH / 2;
    
    const dx = mx - cx;
    const dy = my - cy;
    
    const cos = Math.cos(-this.rotation);
    const sin = Math.sin(-this.rotation);
    
    const rx = dx * cos - dy * sin;
    const ry = dx * sin + dy * cos;
    
    // Check all 4 corners
    const corners = [
      [-scaledW / 2, -scaledH / 2],
      [scaledW / 2, -scaledH / 2],
      [scaledW / 2, scaledH / 2],
      [-scaledW / 2, scaledH / 2]
    ];
    
    for (const c of corners) {
      if (Math.sqrt(Math.pow(rx - c[0], 2) + Math.pow(ry - c[1], 2)) < 15) {
        return true;
      }
    }
    return false;
  }

  rotateHandleContains(mx, my, scale) {
    const scaledX = this.x / scale;
    const scaledY = this.y / scale;
    const scaledW = this.width / scale;
    const scaledH = this.height / scale;
    
    const cx = scaledX + scaledW / 2;
    const cy = scaledY + scaledH / 2;
    
    const dx = mx - cx;
    const dy = my - cy;
    
    const cos = Math.cos(-this.rotation);
    const sin = Math.sin(-this.rotation);
    
    const rx = dx * cos - dy * sin;
    const ry = dx * sin + dy * cos;
    
    return Math.sqrt(Math.pow(rx, 2) + Math.pow(ry - (-scaledH/2 - 24), 2)) < 15;
  }
}

const Canvas = forwardRef(({ textureCanvasRef, onTextureUpdated, modelUrl, setModelUrl, showUv, bgColor }, ref) => {
  const displayCanvasRef = useRef(null);
  const containerRef = useRef(null);
  
  const uploadImageRef = useRef(null);

  const imagesRef = useRef([]);
  const [selectedImage, setSelectedImage] = useState(null);
  const selectedImageRef = useRef(null);
  const modeRef = useRef(null);
  const isDraggingRef = useRef(false);
  const dragDataRef = useRef({});

  const currentMeshRef = useRef(null);
  const canvasScaleRef = useRef(1);
  const [cursorStyle, setCursorStyle] = useState('default');

  useImperativeHandle(ref, () => ({
    uploadImage: (file) => {
      onUploadImage(file);
    }
  }));

  // Initialize bake canvas
  useEffect(() => {
    if (!textureCanvasRef) return;
    if (textureCanvasRef.current) return;

    const canvas = document.createElement('canvas');
    canvas.width = TEXTURE_WIDTH;
    canvas.height = TEXTURE_HEIGHT;
    textureCanvasRef.current = canvas;
  }, [textureCanvasRef]);

  const redrawAll = () => {
    const displayCanvas = displayCanvasRef.current;
    if (!displayCanvas) return;
    const displayCtx = displayCanvas.getContext('2d');
    
    const bakeCanvas = textureCanvasRef.current;
    if (!bakeCanvas) return;
    const bakeCtx = bakeCanvas.getContext('2d');

    // Bake
    bakeCtx.clearRect(0, 0, bakeCanvas.width, bakeCanvas.height);
    bakeCtx.fillStyle = bgColor;
    bakeCtx.fillRect(0, 0, bakeCanvas.width, bakeCanvas.height);

    imagesRef.current.forEach(img => {
      bakeCtx.save();
      bakeCtx.globalAlpha = img.opacity;
      bakeCtx.translate(img.x + img.width / 2, img.y + img.height / 2);
      bakeCtx.rotate(img.rotation);
      bakeCtx.drawImage(img.img, -img.width / 2, -img.height / 2, img.width, img.height);
      bakeCtx.restore();
    });

    onTextureUpdated();

    // Display
    displayCtx.clearRect(0, 0, displayCanvas.width, displayCanvas.height);

    if (showUv && currentMeshRef.current) {
      drawUVs(currentMeshRef.current, displayCtx, displayCanvas.width, displayCanvas.height);
    }

    imagesRef.current.forEach(img => {
      img.draw(displayCtx, canvasScaleRef.current, img === selectedImageRef.current);
    });
  };

  const drawUVs = (mesh, ctx, w, h) => {
    const geometry = mesh.geometry;
    if (!geometry.attributes.uv) return;

    const uvAttr = geometry.attributes.uv;
    const index = geometry.index;

    ctx.save();
    ctx.strokeStyle = 'rgba(59, 130, 246, 0.4)';
    ctx.lineWidth = 1;

    ctx.beginPath();
    
    const drawUVTriangle = (a, b, c) => {
      const arr = [a, b, c];
      for (let i = 0; i < 3; i++) {
        const current = arr[i];
        const next = arr[(i + 1) % 3];

        const x1 = uvAttr.getX(current) * w;
        const y1 = uvAttr.getY(current) * h;
        const x2 = uvAttr.getX(next) * w;
        const y2 = uvAttr.getY(next) * h;

        if (i === 0) ctx.moveTo(x1, y1);
        else ctx.lineTo(x1, y1);
        if (i === 2) ctx.lineTo(x2, y2);
      }
    };

    if (index) {
      for (let i = 0; i < index.count; i += 3) {
        drawUVTriangle(index.getX(i), index.getX(i + 1), index.getX(i + 2));
      }
    } else {
      for (let i = 0; i < uvAttr.count; i += 3) {
        drawUVTriangle(i, i + 1, i + 2);
      }
    }

    ctx.stroke();
    ctx.restore();
  };

  useEffect(() => {
    currentMeshRef.current = null;
    if (!modelUrl) {
        redrawAll();
        return;
    }
    const loader = new GLTFLoader();
    loader.load(modelUrl, (gltf) => {
      gltf.scene.traverse((child) => {
        if (child.isMesh && !currentMeshRef.current) {
          currentMeshRef.current = child;
        }
      });
      redrawAll();
    });
  }, [modelUrl]);

  useEffect(() => {
    redrawAll();
  }, [showUv, bgColor]);

  useEffect(() => {
    const resizeAll = () => {
      if (!containerRef.current || !displayCanvasRef.current) return;
      
      const container = containerRef.current;
      const padding = 40;
      const size = Math.min(container.clientWidth, container.clientHeight) - padding;
      
      displayCanvasRef.current.width = size;
      displayCanvasRef.current.height = size;
      canvasScaleRef.current = TEXTURE_WIDTH / size;
      
      redrawAll();
    };
    
    window.addEventListener('resize', resizeAll);
    setTimeout(resizeAll, 100);
    
    return () => window.removeEventListener('resize', resizeAll);
  }, []);

  const handlePointerDown = (e) => {
    const displayCanvas = displayCanvasRef.current;
    if (!displayCanvas) return;
    
    const rect = displayCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    let clickedImage = null;
    let mode = null;

    for (let i = imagesRef.current.length - 1; i >= 0; i--) {
      const img = imagesRef.current[i];
      
      if (img === selectedImageRef.current && img.rotateHandleContains(mx, my, canvasScaleRef.current)) {
        mode = 'rotate';
        isDraggingRef.current = true;
        break;
      }
      
      if (img === selectedImageRef.current && img.resizeHandleContains(mx, my, canvasScaleRef.current)) {
        mode = 'resize';
        isDraggingRef.current = true;
        const scale = canvasScaleRef.current;
        const cx = img.x / scale + img.width / scale / 2;
        const cy = img.y / scale + img.height / scale / 2;
        const startDist = Math.sqrt((mx - cx) ** 2 + (my - cy) ** 2) || 1;
        dragDataRef.current = {
          startMx: mx, startMy: my,
          startImgX: img.x, startImgY: img.y,
          startImgW: img.width, startImgH: img.height,
          centerX: cx, centerY: cy,
          startDist,
        };
        break;
      }
      
      if (img.contains(mx, my, canvasScaleRef.current)) {
        clickedImage = img;
        mode = 'move';
        isDraggingRef.current = true;
        dragDataRef.current = { startMx: mx, startMy: my, startImgX: img.x, startImgY: img.y };
        break;
      }
    }

    if (mode !== 'rotate' && mode !== 'resize') {
      selectedImageRef.current = clickedImage;
      setSelectedImage(clickedImage);
    }
    modeRef.current = mode;
    
    redrawAll();
  };

  const handlePointerMove = (e) => {
    if (!isDraggingRef.current || !selectedImageRef.current) return;

    const displayCanvas = displayCanvasRef.current;
    const rect = displayCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    
    const img = selectedImageRef.current;
    const scale = canvasScaleRef.current;
    const mode = modeRef.current;
    const dragData = dragDataRef.current;

    if (mode === 'move') {
      const dx = (mx - dragData.startMx) * scale;
      const dy = (my - dragData.startMy) * scale;
      img.x = dragData.startImgX + dx;
      img.y = dragData.startImgY + dy;
    }
    
    if (mode === 'resize') {
      const currDist = Math.sqrt((mx - dragData.centerX) ** 2 + (my - dragData.centerY) ** 2);
      const scaleRatio = currDist / dragData.startDist;
      const newW = Math.max(20, dragData.startImgW * scaleRatio);
      const newH = dragData.startImgH * scaleRatio;
      // Keep center stationary
      img.x = dragData.startImgX + (dragData.startImgW - newW) / 2;
      img.y = dragData.startImgY + (dragData.startImgH - newH) / 2;
      img.width = newW;
      img.height = newH;
    }

    if (mode === 'rotate') {
      const scaledX = img.x / scale;
      const scaledY = img.y / scale;
      const scaledW = img.width / scale;
      const scaledH = img.height / scale;
      const cx = scaledX + scaledW / 2;
      const cy = scaledY + scaledH / 2;
      img.rotation = Math.atan2(my - cy, mx - cx) + Math.PI / 2;
    }

    redrawAll();
  };

  // Hover detection for dynamic cursor (only when not dragging)
  const handlePointerHover = (e) => {
    if (isDraggingRef.current) return;
    const displayCanvas = displayCanvasRef.current;
    if (!displayCanvas) return;
    const rect = displayCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const scale = canvasScaleRef.current;
    const sel = selectedImageRef.current;

    if (sel) {
      if (sel.rotateHandleContains(mx, my, scale)) {
        setCursorStyle('grab');
        return;
      }
      if (sel.resizeHandleContains(mx, my, scale)) {
        setCursorStyle('nwse-resize');
        return;
      }
    }
    for (let i = imagesRef.current.length - 1; i >= 0; i--) {
      if (imagesRef.current[i].contains(mx, my, scale)) {
        setCursorStyle('move');
        return;
      }
    }
    setCursorStyle('default');
  };

  // Update cursor while dragging
  const handlePointerMoveWithCursor = (e) => {
    if (isDraggingRef.current) {
      const mode = modeRef.current;
      if (mode === 'rotate') setCursorStyle('grabbing');
      else if (mode === 'resize') setCursorStyle('nwse-resize');
      else if (mode === 'move') setCursorStyle('move');
    } else {
      handlePointerHover(e);
    }
    handlePointerMove(e);
  };

  const handlePointerUp = () => {
    isDraggingRef.current = false;
    modeRef.current = null;
  };

  useEffect(() => {
    window.addEventListener('pointerup', handlePointerUp);
    return () => window.removeEventListener('pointerup', handlePointerUp);
  }, []);

  const onUploadImage = (fileOrUrl) => {
    if (!fileOrUrl) return;
    const url = typeof fileOrUrl === 'string' ? fileOrUrl : URL.createObjectURL(fileOrUrl);
    const img = new Image();
    img.onload = () => {
      const newImg = new DraggableImage(img, TEXTURE_WIDTH);
      imagesRef.current.push(newImg);
      selectedImageRef.current = newImg;
      setSelectedImage(newImg);
      redrawAll();
    };
    img.src = url;
  };
  
  const onDelete = () => {
    if (!selectedImageRef.current) return;
    imagesRef.current = imagesRef.current.filter(i => i !== selectedImageRef.current);
    selectedImageRef.current = null;
    setSelectedImage(null);
    redrawAll();
  };
  
  const onBringForward = () => {
    if (!selectedImageRef.current) return;
    const idx = imagesRef.current.indexOf(selectedImageRef.current);
    if (idx < imagesRef.current.length - 1) {
      [imagesRef.current[idx], imagesRef.current[idx + 1]] = [imagesRef.current[idx + 1], imagesRef.current[idx]];
      redrawAll();
    }
  };

  const onSendBackward = () => {
    if (!selectedImageRef.current) return;
    const idx = imagesRef.current.indexOf(selectedImageRef.current);
    if (idx > 0) {
      [imagesRef.current[idx], imagesRef.current[idx - 1]] = [imagesRef.current[idx - 1], imagesRef.current[idx]];
      redrawAll();
    }
  };

  return (
    <div className="flex-1 flex flex-col relative" style={{ background: '#f5efe6' }}>
      <div className="flex-1 relative overflow-hidden" ref={containerRef}>
        <div
          className="absolute inset-0 opacity-[0.05]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(0,0,0,.15) 1px,transparent 1px),linear-gradient(90deg,rgba(0,0,0,.15) 1px,transparent 1px)',
            backgroundSize: '40px 40px',
          }}
        />

        <div className="absolute inset-0 flex items-center justify-center p-4">
          <div className="relative" style={{ boxShadow: '0 8px 24px rgba(0,0,0,0.15)', background: '#fff' }}>
            <canvas
              ref={displayCanvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMoveWithCursor}
              style={{ cursor: cursorStyle }}
              className="touch-none"
            />
          </div>
        </div>
        
        {/* Selected Image Controls */}
        {selectedImage && (
            <div className="absolute top-4 right-4 z-20 flex gap-2 bg-white/90 backdrop-blur p-2 rounded-xl shadow-sm border border-gray-100">
              <CtrlBtn title="Bring Forward" onClick={onBringForward}>↑ Forward</CtrlBtn>
              <CtrlBtn title="Send Backward" onClick={onSendBackward}>↓ Backward</CtrlBtn>
              <div className="w-px h-4 bg-gray-300 my-auto mx-1" />
              <CtrlBtn title="Delete" onClick={onDelete} danger>🗑 Delete</CtrlBtn>
            </div>
        )}
      </div>
    </div>
  );
});

export default Canvas;

function CtrlBtn({ title, onClick, children, danger }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={`rounded px-2.5 py-1.5 text-xs font-bold transition-colors border-none cursor-pointer ${
        danger ? 'bg-red-50 text-red-600 hover:bg-red-100' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
      }`}
    >
      {children}
    </button>
  );
}
