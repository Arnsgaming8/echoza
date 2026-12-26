import styled from 'styled-components';

const StyledBadge = styled.span<{ $count: number }>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 17px;
  padding: 0 4px;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.colors.primary.echoBlue};
  color: ${({ theme }) => theme.colors.primary.softWhite};
  border: 1px solid ${({ theme }) => theme.colors.border};
  font-size: 11px;
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  letter-spacing: 0.3px;
  line-height: 1;
  animation: fadeIn 0.2s ease;
`;

interface BadgeProps {
  count: number;
}

export default function Badge({ count }: BadgeProps) {
  if (count <= 0) return null;
  return <StyledBadge $count={count}>{count > 99 ? '99+' : count}</StyledBadge>;
}
