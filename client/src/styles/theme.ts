const lightPigments = ['#B3341C', '#2E6B5E', '#2F4A7A', '#8A5A1B', '#6B3F6E', '#2B6577', '#7A3B2E'];
const darkPigments = ['#D8623C', '#74A695', '#8AA0CE', '#C89A54', '#B58CBC', '#6FA8B8', '#C68069'];

export const lightTheme = {
  mode: 'light',
  colors: {
    primary: {
      echoBlue: '#B3341C',
      echoGreen: '#2E6B5E',
      deepNavy: '#17130E',
      softWhite: '#FBF6EA',
    },
    secondary: {
      mintGlow: '#2E6B5E',
      warmGray: '#8A8071',
    },
    bubble: {
      sent: '#FBF6EA',
      received: '#FBF6EA',
    },
    text: {
      primary: '#17130E',
      secondary: '#6E6455',
      white: '#FBF6EA',
      dark: '#17130E',
    },
    bg: {
      main: '#F3ECDC',
      sidebar: '#F7F1E3',
      card: '#FBF6EA',
      input: '#F7F1E3',
      hover: '#E9DFC9',
      glass: 'rgba(23, 19, 14, 0.05)',
    },
    border: '#241F18',
    shadow: 'rgba(23, 19, 14, 0.55)',
    danger: '#A82A16',
    pigments: lightPigments,
  },
  spacing: {
    xs: '4px',
    sm: '8px',
    md: '16px',
    lg: '24px',
    xl: '32px',
    xxl: '48px',
  },
  radius: {
    sm: '3px',
    md: '5px',
    lg: '7px',
    xl: '10px',
    round: '50%',
    pill: '9999px',
  },
  font: {
    family: "'Chillax', -apple-system, BlinkMacSystemFont, sans-serif",
    display: "'Chewy', cursive",
    nunito: "'Nunito', -apple-system, BlinkMacSystemFont, sans-serif",
    size: {
      xs: '12px',
      sm: '14px',
      md: '16px',
      lg: '20px',
      xl: '24px',
      xxl: '32px',
      hero: '48px',
    },
    weight: {
      regular: 400,
      medium: 500,
      semibold: 600,
      bold: 700,
      extrabold: 800,
    },
  },
  transition: '0.14s ease',
  shadow: {
    sm: '2px 2px 0 #241F18',
    md: '4px 4px 0 #241F18',
    lg: '7px 7px 0 #241F18',
    glow: '2px 2px 0 #241F18',
  },
};

export const darkTheme = {
  ...lightTheme,
  mode: 'dark',
  colors: {
    ...lightTheme.colors,
    primary: {
      echoBlue: '#E2683F',
      echoGreen: '#74A695',
      deepNavy: '#F2EADA',
      softWhite: '#F4ECDB',
    },
    bubble: {
      sent: '#1D1913',
      received: '#1D1913',
    },
    text: {
      primary: '#F2EADA',
      secondary: '#A99D88',
      white: '#FBF6EA',
      dark: '#F2EADA',
    },
    bg: {
      main: '#12100C',
      sidebar: '#191510',
      card: '#1D1913',
      input: '#191510',
      hover: '#2A241C',
      glass: 'rgba(242, 234, 218, 0.06)',
    },
    border: '#3A3227',
    shadow: 'rgba(0, 0, 0, 0.6)',
    danger: '#A82A16',
    pigments: darkPigments,
  },
  shadow: {
    sm: '2px 2px 0 #050403',
    md: '4px 4px 0 #050403',
    lg: '7px 7px 0 #050403',
    glow: '2px 2px 0 #050403',
  },
};

export type Theme = typeof lightTheme;
