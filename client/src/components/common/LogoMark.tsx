import styled from 'styled-components';
import logoUrl from '../../assets/echoza-logo.svg';

const LogoMark = styled.img<{ $size?: number }>`
  width: ${({ $size = 24 }) => $size}px;
  height: ${({ $size = 24 }) => $size}px;
  object-fit: contain;
  flex-shrink: 0;
  display: block;
`;

export default function Logo({ size = 24 }: { size?: number }) {
  return <LogoMark src={logoUrl} alt="" aria-hidden="true" $size={size} />;
}
