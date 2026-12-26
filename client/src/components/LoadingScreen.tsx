import styled, { keyframes } from 'styled-components';
import { LogoMark } from './common';

const pulse = keyframes`
  0%, 100% { opacity: 0.4; }
  50% { opacity: 1; }
`;

const fadeIn = keyframes`
  from { opacity: 0; transform: scale(0.9); }
  to { opacity: 1; transform: scale(1); }
`;

const fadeOut = keyframes`
  from { opacity: 1; }
  to { opacity: 0; }
`;

const fill = keyframes`
  from { width: 0%; }
  to { width: 100%; }
`;

const Wrapper = styled.div<{ $hiding: boolean }>`
  position: fixed;
  inset: 0;
  z-index: 99999;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 26px;
  background-color: ${({ theme }) => theme.colors.bg.main};
  background-image: radial-gradient(${({ theme }) => theme.colors.border}14 0.7px, transparent 0.8px);
  background-size: 18px 18px;
  animation: ${({ $hiding }) => $hiding ? fadeOut : 'none'} 0.35s ease forwards;
  pointer-events: ${({ $hiding }) => $hiding ? 'none' : 'auto'};
`;

const BarTrack = styled.div`
  width: 168px;
  height: 12px;
  padding: 2px;
  border: 2px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.colors.bg.input};
  box-shadow: ${({ theme }) => theme.shadow.sm};
  overflow: hidden;
`;

const BarFill = styled.div`
  height: 100%;
  width: 0%;
  border-radius: ${({ theme }) => theme.radius.pill};
  background: ${({ theme }) => theme.colors.primary.echoBlue};
  animation: ${fill} 0.9s cubic-bezier(0.22, 1, 0.36, 1) forwards;
`;

const Text = styled.p`
  font-size: ${({ theme }) => theme.font.size.sm};
  letter-spacing: 0.6px;
  color: ${({ theme }) => theme.colors.text.secondary};
  animation: ${pulse} 1.6s ease-in-out infinite;
`;

interface LoadingScreenProps {
  visible: boolean;
}

export default function LoadingScreen({ visible }: LoadingScreenProps) {
  return (
    <Wrapper $hiding={!visible}>
      <LogoMark size={56} />
      <Text>one sec...</Text>
      <BarTrack>
        <BarFill />
      </BarTrack>
    </Wrapper>
  );
}
