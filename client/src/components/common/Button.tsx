import styled, { css } from 'styled-components';

interface ButtonProps {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  style?: React.CSSProperties;
}

const variants = {
  primary: css`
    background: ${({ theme }) => theme.colors.primary.echoBlue};
    color: ${({ theme }) => theme.colors.primary.softWhite};
    border-color: ${({ theme }) => theme.colors.border};
    box-shadow: ${({ theme }) => theme.shadow.sm};
    &:hover:not(:disabled) {
      transform: translate(-1px, -1px);
      box-shadow: ${({ theme }) => theme.shadow.md};
    }
    &:active:not(:disabled) {
      transform: translate(2px, 2px);
      box-shadow: none;
    }
  `,
  secondary: css`
    background: ${({ theme }) => theme.colors.bg.card};
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: ${({ theme }) => theme.colors.border};
    box-shadow: ${({ theme }) => theme.shadow.sm};
    &:hover:not(:disabled) {
      transform: translate(-1px, -1px);
      box-shadow: ${({ theme }) => theme.shadow.md};
    }
    &:active:not(:disabled) {
      transform: translate(2px, 2px);
      box-shadow: none;
    }
  `,
  ghost: css`
    background: transparent;
    color: ${({ theme }) => theme.colors.text.primary};
    border-color: transparent;
    &:hover:not(:disabled) {
      background: ${({ theme }) => theme.colors.bg.hover};
    }
  `,
  danger: css`
    background: ${({ theme }) => theme.colors.danger};
    color: ${({ theme }) => theme.colors.primary.softWhite};
    border-color: ${({ theme }) => theme.colors.border};
    box-shadow: ${({ theme }) => theme.shadow.sm};
    &:hover:not(:disabled) {
      transform: translate(-1px, -1px);
      box-shadow: ${({ theme }) => theme.shadow.md};
    }
    &:active:not(:disabled) {
      transform: translate(2px, 2px);
      box-shadow: none;
    }
  `,
};

const sizes = {
  sm: css`
    padding: 5px 12px;
    font-size: ${({ theme }) => theme.font.size.sm};
  `,
  md: css`
    padding: 9px 18px;
    font-size: ${({ theme }) => theme.font.size.md};
  `,
  lg: css`
    padding: 13px 26px;
    font-size: ${({ theme }) => theme.font.size.lg};
  `,
};

const StyledButton = styled.button<{
  $variant: string;
  $size: string;
  $fullWidth?: boolean;
}>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1.5px solid transparent;
  font-weight: ${({ theme }) => theme.font.weight.medium};
  letter-spacing: 0.2px;
  transition: transform ${({ theme }) => theme.transition},
              box-shadow ${({ theme }) => theme.transition},
              background ${({ theme }) => theme.transition};
  width: ${({ $fullWidth }) => ($fullWidth ? '100%' : 'auto')};
  white-space: nowrap;

  &:disabled {
    opacity: 0.45;
    cursor: not-allowed;
    box-shadow: none;
  }

  ${({ $variant }) => variants[$variant as keyof typeof variants]}
  ${({ $size }) => sizes[$size as keyof typeof sizes]}
`;

export default function Button({
  variant = 'primary',
  size = 'md',
  fullWidth,
  disabled,
  children,
  onClick,
  type = 'button',
  style,
}: ButtonProps) {
  return (
    <StyledButton
      $variant={variant}
      $size={size}
      $fullWidth={fullWidth}
      disabled={disabled}
      onClick={onClick}
      type={type}
      style={style}
    >
      {children}
    </StyledButton>
  );
}
