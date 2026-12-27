import { useState, useEffect } from 'react';
import { Link, Navigate } from 'react-router-dom';
import styled from 'styled-components';
import { FiInfo } from 'react-icons/fi';
import { Button, Input, PasswordInput } from '../components/common';
import { useAuth } from '../contexts/AuthContext';
import { apiUrl } from '../utils/api';
import { withDeviceHeaders } from '../utils/deviceId';
import { getEmailError } from '../utils/validateEmail';

const RECAPTCHA_SITE_KEY = '6LcrA5QtAAAAAFljpPpdnLc66yt-ZQahjx8v-PG4';
let recaptchaWidgetId: number | null = null;

function renderRecaptchaWidget() {
  if (recaptchaWidgetId !== null) {
    try {
      (window as any).grecaptcha?.reset(recaptchaWidgetId);
    } catch {}
  }
  const container = document.getElementById('recaptcha-widget');
  if (container && (window as any).grecaptcha) {
    try {
      recaptchaWidgetId = (window as any).grecaptcha.render(container, {
        sitekey: RECAPTCHA_SITE_KEY,
        theme: 'light',
      });
    } catch {
      recaptchaWidgetId = null;
    }
  }
}

function loadRecaptcha() {
  if (document.getElementById('recaptcha-script')) {
    renderRecaptchaWidget();
    return;
  }
  (window as any).onRecaptchaLoad = renderRecaptchaWidget;
  const script = document.createElement('script');
  script.id = 'recaptcha-script';
  script.src = 'https://www.google.com/recaptcha/api.js?onload=onRecaptchaLoad&render=explicit';
  script.async = true;
  script.defer = true;
  document.head.appendChild(script);
}

function getRecaptchaResponse(): string {
  if (!(window as any).grecaptcha || recaptchaWidgetId === null) return '';
  try {
    return (window as any).grecaptcha.getResponse(recaptchaWidgetId) || '';
  } catch {
    return '';
  }
}

function resetRecaptcha() {
  if (recaptchaWidgetId !== null && (window as any).grecaptcha) {
    try {
      (window as any).grecaptcha.reset(recaptchaWidgetId);
    } catch {}
  }
}

const Wrapper = styled.div`
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing.xl};
  background: transparent;
`;

const Card = styled.div`
  width: 100%;
  max-width: 420px;
  padding: ${({ theme }) => theme.spacing.xl};
  border-radius: ${({ theme }) => theme.radius.sm};
  background: ${({ theme }) => theme.colors.bg.card};
  box-shadow: ${({ theme }) => theme.shadow.md};
  animation: fadeIn 0.4s ease;
  border: 1.5px solid ${({ theme }) => theme.colors.border};

  @media (max-width: 480px) {
    padding: ${({ theme }) => theme.spacing.lg} ${({ theme }) => theme.spacing.md};
  }
`;

const LogoLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-family: ${({ theme }) => theme.font.display};
  font-size: 25px;
  color: ${({ theme }) => theme.colors.text.primary};
  letter-spacing: 0.6px;
  margin-bottom: 16px;
`;

const LogoImg = styled.img`
  width: 26px;
  height: 26px;
  display: block;
`;

const Title = styled.h2`
  font-family: ${({ theme }) => theme.font.display};
  font-size: 32px;
  font-weight: 400;
  margin-bottom: ${({ theme }) => theme.spacing.xs};
  letter-spacing: 0.5px;
  color: ${({ theme }) => theme.colors.text.primary};

  @media (max-width: 480px) {
    font-size: ${({ theme }) => theme.font.size.xl};
  }
`;

const Subtitle = styled.p`
  color: ${({ theme }) => theme.colors.text.secondary};
  margin-bottom: ${({ theme }) => theme.spacing.xl};
  line-height: 1.5;
`;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.md};
`;

const SignupLink = styled(Link)`
  display: block;
  text-align: center;
  margin-top: ${({ theme }) => theme.spacing.md};
  font-size: ${({ theme }) => theme.font.size.sm};
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  font-weight: ${({ theme }) => theme.font.weight.medium};

  &:hover {
    text-decoration: underline;
  }
`;

const InactivityNotice = styled.div`
  display: flex;
  gap: 10px;
  align-items: flex-start;
  background: ${({ theme }) => theme.colors.bg.card};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  border-left: 3px solid ${({ theme }) => theme.colors.primary.echoBlue};
  color: ${({ theme }) => theme.colors.text.primary};
  padding: 11px 13px;
  border-radius: ${({ theme }) => theme.radius.sm};
  font-size: ${({ theme }) => theme.font.size.sm};
  line-height: 1.45;
  margin-bottom: ${({ theme }) => theme.spacing.lg};
`;

const InactivityNoticeIcon = styled.span`
  flex-shrink: 0;
  font-size: 18px;
  line-height: 1;
  color: ${({ theme }) => theme.colors.primary.echoBlue};
`;

const InactivityNoticeBody = styled.div`
  flex: 1;

  strong {
    display: block;
    font-weight: ${({ theme }) => theme.font.weight.bold};
    margin-bottom: 2px;
  }
`;

const ErrorMsg = styled.div`
  background: ${({ theme }) => theme.colors.danger}15;
  color: ${({ theme }) => theme.colors.danger};
  padding: 10px 14px;
  border-radius: ${({ theme }) => theme.radius.sm};
  font-size: ${({ theme }) => theme.font.size.sm};
  text-align: center;
`;

const RequirementsBox = styled.div<{ $visible: boolean }>`
  display: ${({ $visible }) => ($visible ? 'flex' : 'none')};
  flex-direction: column;
  gap: 6px;
  background: ${({ theme }) => theme.colors.bg.main};
  border: 1px solid ${({ theme }) => theme.colors.border};
  border-radius: ${({ theme }) => theme.radius.sm};
  padding: 10px 14px;
  margin-top: -4px;
`;

const RequirementRow = styled.div<{ $met: boolean }>`
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: ${({ theme }) => theme.font.size.sm};
  color: ${({ $met, theme }) => ($met ? theme.colors.secondary.mintGlow : theme.colors.text.secondary)};
  transition: color 0.2s ease;
`;

const RequirementMark = styled.span`
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  font-weight: 700;
`;

const RecaptchaWrap = styled.div`
  display: flex;
  justify-content: center;
  margin-top: 4px;
  overflow: hidden;

  @media (max-width: 380px) {
    transform: scale(0.85);
    transform-origin: center top;
    margin-bottom: -6px;
  }

  @media (max-width: 340px) {
    transform: scale(0.75);
    transform-origin: center top;
    margin-bottom: -12px;
  }
`;

export default function Signup() {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [usernameError, setUsernameError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [serverError, setServerError] = useState('');
  const [loading, setLoading] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [justSignedUp, setJustSignedUp] = useState(false);
  const { login, isAuthenticated } = useAuth();
  const signedInTarget = justSignedUp ? '/welcome' : '/dashboard';

  useEffect(() => {
    loadRecaptcha();
  }, []);

  useEffect(() => {
    if (isAuthenticated && (window.navigator as any).standalone) {
      window.location.href = signedInTarget;
    }
  }, [isAuthenticated, signedInTarget]);

  const handleUsernameChange = (value: string) => {
    setUsername(value);
    const trimmed = value.trim();
    if (trimmed && !/^[a-zA-Z0-9_]{3,20}$/.test(trimmed)) {
      setUsernameError('3-20 characters (letters, numbers, underscores, no spaces)');
    } else {
      setUsernameError('');
    }
  };

  const handleEmailChange = (value: string) => {
    setEmail(value);
    setEmailError(getEmailError(value) || '');
  };

  const handlePasswordChange = (value: string) => {
    setPassword(value);
    if (value.trim().length < 8) {
      setPasswordError('Must be at least 8 characters');
    } else {
      setPasswordError('');
    }
  };

  const requirements = [
    { label: 'At least 8 characters', met: password.length >= 8 },
    { label: 'One uppercase letter (A-Z)', met: /[A-Z]/.test(password) },
    { label: 'One lowercase letter (a-z)', met: /[a-z]/.test(password) },
    { label: 'One number (0-9)', met: /[0-9]/.test(password) },
    { label: 'One special character (!@#$%^&*)', met: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>/?]/.test(password) },
  ];
  const showRequirements = passwordFocused && password.length > 0 && !requirements.every((r) => r.met);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError('');
    if (usernameError || emailError || passwordError) return;
    if (!username || !password) {
      setServerError('Please fill in all fields');
      return;
    }
    const emailCheck = getEmailError(email);
    if (emailCheck) {
      setServerError(emailCheck);
      return;
    }

    setLoading(true);
    try {
      const recaptchaToken = getRecaptchaResponse();
      if (!recaptchaToken) {
        setServerError('Please complete the CAPTCHA');
        setLoading(false);
        return;
      }
      const res = await fetch(
        apiUrl('/api/auth/register'),
        withDeviceHeaders({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            username: username.trim(),
            email: email.trim(),
            password: password.trim(),
            recaptcha_token: recaptchaToken,
          }),
        }),
      );
      const data = await res.json();
      if (!res.ok) {
        setServerError(data.error || 'Registration failed');
        resetRecaptcha();
        return;
      }
      setJustSignedUp(true);
      login(data.user);
      try {
        localStorage.setItem('echoza-accountCreatedAt', new Date().toISOString());
        localStorage.removeItem('echoza-inactivityBannerDismissed');
      } catch {}
      resetRecaptcha();
    } catch {
      setServerError('Connection error. Please try again.');
      resetRecaptcha();
    } finally {
      setLoading(false);
    }
  };

  if (isAuthenticated && !(window.navigator as any).standalone) {
    return <Navigate to={signedInTarget} replace />;
  }

  return (
    <Wrapper>
      <Card>
        <LogoLink to="/">
          <LogoImg src="/echoza-logo.svg" alt="" />
          Echoza
        </LogoLink>
        <Title>Create your account</Title>
        <Subtitle>Free calls, texts, and video. No phone number needed.</Subtitle>
        <InactivityNotice>
          <InactivityNoticeIcon aria-hidden="true"><FiInfo size={18} /></InactivityNoticeIcon>
          <InactivityNoticeBody>
            <strong>Quick heads up. Accounts expire after 2 weeks of inactivity.</strong>
            If you don&apos;t sign in for 14 days, your account and everything in it gets permanently deleted. Just sign in occasionally to keep it alive.
          </InactivityNoticeBody>
        </InactivityNotice>
        <Form onSubmit={handleSubmit}>
          {serverError && <ErrorMsg>{serverError}</ErrorMsg>}
          <Input
            label="Username"
            placeholder="3-20 characters, no spaces"
            value={username}
            onChange={handleUsernameChange}
            error={usernameError}
            disabled={loading}
          />
          <Input
            label="Email (Optional)"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={handleEmailChange}
            error={emailError}
            disabled={loading}
          />
          <PasswordInput
            label="Password"
            placeholder="Enter password (8+ characters)"
            value={password}
            onChange={handlePasswordChange}
            onFocus={() => setPasswordFocused(true)}
            onBlur={() => setPasswordFocused(false)}
            error={passwordError}
            disabled={loading}
          />
          <RequirementsBox $visible={showRequirements}>
            {requirements.map((r) => (
              <RequirementRow key={r.label} $met={r.met}>
                <RequirementMark>{r.met ? '\u2713' : '\u25CB'}</RequirementMark>
                {r.label}
              </RequirementRow>
            ))}
          </RequirementsBox>
          <RecaptchaWrap id="recaptcha-widget" />
          <Button type="submit" fullWidth disabled={loading || !!usernameError || !!passwordError}>
            {loading ? 'Creating Account...' : 'Create Account'}
          </Button>
        </Form>
        <SignupLink to="/login">Already have an account? Welcome back</SignupLink>
      </Card>
    </Wrapper>
  );
}
