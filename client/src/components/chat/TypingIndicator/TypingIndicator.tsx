import styled, { keyframes } from 'styled-components';

const bounce = keyframes`
  0%, 80%, 100% { transform: translateY(0); }
  40% { transform: translateY(-5px); }
`;

const Wrapper = styled.div`
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 16px 12px;
  animation: fadeIn 0.2s ease;
`;

const Dots = styled.div`
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 7px 10px;
  background: ${({ theme }) => theme.colors.bg.card};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.sm};
  box-shadow: ${({ theme }) => theme.shadow.sm};
`;

const Dot = styled.span<{ $delay: number }>`
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: ${({ theme }) => theme.colors.primary.echoBlue};
  animation: ${bounce} 1.4s ease infinite;
  animation-delay: ${({ $delay }) => $delay}s;
`;

const Label = styled.span`
  font-family: ${({ theme }) => theme.font.display};
  font-size: 14px;
  letter-spacing: 0.3px;
  color: ${({ theme }) => theme.colors.text.secondary};
`;

interface TypingIndicatorProps {
  username: string;
}

export default function TypingIndicator({ username }: TypingIndicatorProps) {
  return (
    <Wrapper>
      <Dots>
        <Dot $delay={0} />
        <Dot $delay={0.2} />
        <Dot $delay={0.4} />
      </Dots>
      <Label>{username} is typing...</Label>
    </Wrapper>
  );
}
