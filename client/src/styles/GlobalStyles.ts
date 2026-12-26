import { createGlobalStyle } from 'styled-components';
import { Theme } from './theme';

const GlobalStyles = createGlobalStyle<{ theme: Theme }>`
  *, *::before, *::after {
    margin: 0;
    padding: 0;
    box-sizing: border-box;
  }

  html, body, #root {
    height: 100%;
    width: 100%;
  }

  body {
    font-family: ${({ theme }) => theme.font.family};
    background-color: ${({ theme }) => theme.colors.bg.main};
    background-image: radial-gradient(${({ theme }) => theme.colors.border}14 0.7px, transparent 0.8px);
    background-size: 18px 18px;
    color: ${({ theme }) => theme.colors.text.primary};
    transition: background ${({ theme }) => theme.transition},
                color ${({ theme }) => theme.transition};
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    touch-action: manipulation;
  }

  ::selection {
    background: ${({ theme }) => theme.colors.primary.echoBlue};
    color: ${({ theme }) => theme.colors.primary.softWhite};
  }

  ::-webkit-scrollbar {
    width: 7px;
    height: 7px;
  }

  ::-webkit-scrollbar-track {
    background: transparent;
  }

  ::-webkit-scrollbar-thumb {
    background: ${({ theme }) => theme.colors.secondary.warmGray}66;
    border-radius: 0;
  }

  ::-webkit-scrollbar-thumb:hover {
    background: ${({ theme }) => theme.colors.secondary.warmGray};
  }

  a {
    color: ${({ theme }) => theme.colors.primary.echoBlue};
    text-decoration: none;
  }

  button {
    cursor: pointer;
    font-family: inherit;
    border: none;
    outline: none;
  }

  input, textarea {
    font-family: inherit;
    outline: none;
    border: none;
  }

  :focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary.echoBlue};
    outline-offset: 2px;
  }

  @keyframes fadeIn {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: translateY(0); }
  }

  @keyframes slideInLeft {
    from { opacity: 0; transform: translateX(-16px); }
    to { opacity: 1; transform: translateX(0); }
  }

  @keyframes slideInRight {
    from { opacity: 0; transform: translateX(16px); }
    to { opacity: 1; transform: translateX(0); }
  }

  @keyframes bounce {
    0%, 80%, 100% { transform: scale(0); }
    40% { transform: scale(1); }
  }

  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.5; }
  }

  .grecaptcha-badge { visibility: hidden; }

  @media (hover: hover) and (pointer: fine) {
    *, *::before, *::after {
      cursor: default !important;
    }

    input, textarea, [contenteditable="true"] {
      cursor: text !important;
    }
  }
`;

export default GlobalStyles;
