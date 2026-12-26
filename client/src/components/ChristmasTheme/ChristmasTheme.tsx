import type { CSSProperties } from 'react';
import styled, { keyframes } from 'styled-components';

interface Flake {
  id: number;
  left: number;
  size: number;
  drift: number;
  delay: number;
  duration: number;
  opacity: number;
  crystal: boolean;
}

function buildFlakes(count: number): Flake[] {
  let seed = 20261206;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  return Array.from({ length: count }, (_, id) => {
    const crystal = rand() > 0.76;
    return {
      id,
      left: rand() * 100,
      size: crystal ? 9 + rand() * 5 : 3 + rand() * 4,
      drift: (rand() - 0.5) * 160,
      delay: -rand() * 16,
      duration: 10 + rand() * 12,
      opacity: 0.28 + rand() * 0.5,
      crystal,
    };
  });
}

const flakes = buildFlakes(34);

const fall = keyframes`
  0% {
    transform: translate3d(0, -10vh, 0) rotate(0deg);
  }
  100% {
    transform: translate3d(var(--flake-drift), 112vh, 0) rotate(360deg);
  }
`;

const twinkle = keyframes`
  0%, 100% { opacity: 0.35; transform: scale(0.85); }
  50% { opacity: 1; transform: scale(1); }
`;

const SnowLayer = styled.div`
  position: fixed;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  z-index: 150;
  --flake-color: ${({ theme }) => (theme.mode === 'dark' ? '#FDFBF3' : '#FFFFFF')};
  --flake-glow: ${({ theme }) =>
    theme.mode === 'dark' ? 'rgba(160, 205, 235, 0.55)' : 'rgba(47, 74, 122, 0.45)'};

  @media (prefers-reduced-motion: reduce) {
    display: none;
  }
`;

const SnowDot = styled.span`
  position: absolute;
  top: -20px;
  width: var(--flake-size);
  height: var(--flake-size);
  border-radius: 50%;
  background: var(--flake-color);
  box-shadow: 0 0 4px var(--flake-glow);
  animation: ${fall} linear infinite;
  will-change: transform;
`;

const SnowCrystal = styled.span`
  position: absolute;
  top: -20px;
  font-size: var(--flake-size);
  line-height: 1;
  color: var(--flake-color);
  text-shadow: 0 0 4px var(--flake-glow);
  animation: ${fall} linear infinite;
  will-change: transform;
`;

export function Snowfall() {
  return (
    <SnowLayer aria-hidden="true">
      {flakes.map((flake) => {
        const style = {
          left: `${flake.left}%`,
          opacity: flake.opacity,
          animationDelay: `${flake.delay}s`,
          animationDuration: `${flake.duration}s`,
          '--flake-size': `${flake.size}px`,
          '--flake-drift': `${flake.drift}px`,
        } as CSSProperties;

        return flake.crystal ? (
          <SnowCrystal key={flake.id} style={style}>
            ❄
          </SnowCrystal>
        ) : (
          <SnowDot key={flake.id} style={style} />
        );
      })}
    </SnowLayer>
  );
}

const Greeting = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  max-width: 320px;
`;

const Lights = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;

  span {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    animation: ${twinkle} 2.6s ease-in-out infinite;
  }

  span:nth-child(3n) {
    background: #b3341c;
    box-shadow: 0 0 6px #b3341c88;
  }

  span:nth-child(3n + 1) {
    background: #2e6b5e;
    box-shadow: 0 0 6px #2e6b5e88;
  }

  span:nth-child(3n + 2) {
    background: #c89a54;
    box-shadow: 0 0 6px #c89a5488;
    animation-delay: 1.2s;
  }
`;

const Merry = styled.h2`
  font-family: ${({ theme }) => theme.font.display};
  font-size: 34px;
  font-weight: 400;
  letter-spacing: 0.5px;
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  text-align: center;
  line-height: 1.15;

  @media (max-width: 480px) {
    font-size: 28px;
  }
`;

const GreetingSub = styled.p`
  font-family: ${({ theme }) => theme.font.nunito};
  font-size: 14px;
  line-height: 1.55;
  color: ${({ theme }) => theme.colors.text.secondary};
  text-align: center;
`;

export function ChristmasGreeting() {
  return (
    <Greeting>
      <Lights aria-hidden="true">
        {Array.from({ length: 9 }).map((_, i) => (
          <span key={i} />
        ))}
      </Lights>
      <Merry>Merry Christmas</Merry>
      <GreetingSub>
        Wishing you warm conversations and a happy holiday season from Arnav.
      </GreetingSub>
    </Greeting>
  );
}
