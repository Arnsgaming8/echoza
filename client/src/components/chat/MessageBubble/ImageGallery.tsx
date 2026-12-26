import React, { useEffect, useCallback, useState } from 'react';
import styled, { keyframes } from 'styled-components';
import { FiX, FiChevronLeft, FiChevronRight } from 'react-icons/fi';

interface ImageGalleryProps {
  images: string[];
  initialIndex: number;
  onClose: () => void;
}

const fadeIn = keyframes`
  from { opacity: 0; }
  to   { opacity: 1; }
`;

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: rgba(0, 0, 0, 0.92);
  display: flex;
  align-items: center;
  justify-content: center;
  animation: ${fadeIn} 0.15s ease;
  user-select: none;
`;

const CloseBtn = styled.button`
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 10;
  background: rgba(255, 255, 255, 0.12);
  border: none;
  border-radius: 50%;
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 22px;
  cursor: pointer;
  transition: background 0.15s;

  &:hover {
    background: rgba(255, 255, 255, 0.25);
  }
`;

const ArrowBtn = styled.button<{ $side: 'left' | 'right' }>`
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  ${({ $side }) => ($side === 'left' ? 'left: 12px' : 'right: 12px')};
  z-index: 10;
  background: rgba(255, 255, 255, 0.1);
  border: none;
  border-radius: 50%;
  width: 48px;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-size: 24px;
  cursor: pointer;
  transition: background 0.15s;

  &:hover {
    background: rgba(255, 255, 255, 0.25);
  }

  @media (max-width: 600px) {
    width: 38px;
    height: 38px;
    font-size: 20px;
  }
`;

const Counter = styled.div`
  position: absolute;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(0, 0, 0, 0.6);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  padding: 5px 14px;
  border-radius: 20px;
  pointer-events: none;
`;

const Img = styled.img`
  max-width: 92vw;
  max-height: 85vh;
  object-fit: contain;
  border-radius: 6px;
  pointer-events: none;
`;

export default function ImageGallery({ images, initialIndex, onClose }: ImageGalleryProps) {
  const [idx, setIdx] = useState(initialIndex);
  const total = images.length;

  const prev = useCallback(() => setIdx(i => (i > 0 ? i - 1 : total - 1)), [total]);
  const next = useCallback(() => setIdx(i => (i < total - 1 ? i + 1 : 0)), [total]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft')  prev();
      if (e.key === 'ArrowRight') next();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, prev, next]);

  return (
    <Overlay onClick={onClose}>
      <CloseBtn onClick={onClose} aria-label="Close gallery">
        <FiX />
      </CloseBtn>

      {total > 1 && (
        <>
          <ArrowBtn $side="left" onClick={(e) => { e.stopPropagation(); prev(); }} aria-label="Previous image">
            <FiChevronLeft />
          </ArrowBtn>
          <ArrowBtn $side="right" onClick={(e) => { e.stopPropagation(); next(); }} aria-label="Next image">
            <FiChevronRight />
          </ArrowBtn>
        </>
      )}

      <Img
        src={images[idx]}
        alt={`Image ${idx + 1} of ${total}`}
        onClick={(e) => e.stopPropagation()}
        draggable={false}
      />

      {total > 1 && (
        <Counter>{idx + 1} / {total}</Counter>
      )}
    </Overlay>
  );
}
