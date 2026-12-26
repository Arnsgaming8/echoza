import styled, { css } from 'styled-components';

interface AvatarProps {
  src?: string;
  username?: string;
  size?: number;
  online?: boolean;
  inCall?: boolean;
  onClick?: () => void;
}

function pigmentFor(seed?: string): string {
  if (!seed) return '#B3341C';
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) % 9973;
  const palette = ['#B3341C', '#2E6B5E', '#2F4A7A', '#8A5A1B', '#6B3F6E', '#2B6577', '#7A3B2E'];
  return palette[hash % palette.length];
}

const Wrapper = styled.div<{ $size: number; $onClick?: () => void }>`
  position: relative;
  width: ${({ $size }) => $size}px;
  height: ${({ $size }) => $size}px;
  flex-shrink: 0;
  cursor: ${({ $onClick }) => ($onClick ? 'pointer' : 'default')};
`;

const shared = css`
  width: 100%;
  height: 100%;
  border-radius: 50%;
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  object-fit: cover;
  display: block;
`;

const Image = styled.img`
  ${shared}
  background: ${({ theme }) => theme.colors.bg.hover};
`;

const Fallback = styled.div<{ $size: number; $pigment: string }>`
  ${shared}
  background: ${({ $pigment }) => $pigment};
  color: ${({ theme }) => theme.colors.primary.softWhite};
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: ${({ $size }) => Math.max($size * 0.38, 12)}px;
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  text-transform: uppercase;
  letter-spacing: 0.5px;
`;

const Dot = styled.span<{ $online: boolean; $inCall: boolean; $size: number }>`
  position: absolute;
  bottom: -3px;
  right: -3px;
  width: ${({ $size }) => Math.max($size * 0.24, 9)}px;
  height: ${({ $size }) => Math.max($size * 0.24, 9)}px;
  border-radius: 50%;
  background: ${({ $inCall, $online, theme }) =>
    $inCall ? '#C97A16' : $online ? theme.colors.secondary.mintGlow : theme.colors.secondary.warmGray};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  transition: background 0.3s ease;
`;

export default function Avatar({ src, username, size = 40, online, inCall, onClick }: AvatarProps) {
  const pigment = pigmentFor(username);
  return (
    <Wrapper $size={size} $onClick={onClick}>
      {src ? (
        <Image src={src} alt={username} />
      ) : (
        <Fallback $size={size} $pigment={pigment}>{username?.[0] || '?'}</Fallback>
      )}
      {online !== undefined && <Dot $online={online} $inCall={inCall === true} $size={size} />}
    </Wrapper>
  );
}
