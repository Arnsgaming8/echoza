import styled from 'styled-components';

const Dot = styled.span<{ $online: boolean; $inCall?: boolean }>`
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: ${({ $online, $inCall, theme }) =>
    $inCall ? '#C97A16' : $online ? theme.colors.secondary.mintGlow : theme.colors.secondary.warmGray};
  transition: background 0.3s ease;
  flex-shrink: 0;
`;

interface StatusDotProps {
  online: boolean;
  inCall?: boolean;
}

export default function StatusDot({ online, inCall }: StatusDotProps) {
  return <Dot $online={online} $inCall={inCall} />;
}
