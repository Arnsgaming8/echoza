import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import styled, { keyframes } from 'styled-components';
import { FiCamera, FiX, FiTrash2 } from 'react-icons/fi';
import { Avatar, Button, Input, PasswordInput } from '../components/common';
import { useAuth } from '../contexts/AuthContext';
import { apiUrl } from '../utils/api';
import { withDeviceHeaders } from '../utils/deviceId';
import GuestPairPanel from '../components/pair/GuestPairPanel';
import QrScanPanel from '../components/pair/QrScanPanel';

const RECAPTCHA_SITE_KEY = '6Lcg0ZMtAAAAAP2ce85gchTgk1j9OBDGzTEpwFiG';
const RECAPTCHA_SCRIPT = `https://www.google.com/recaptcha/api.js?render=${RECAPTCHA_SITE_KEY}`;

function loadRecaptchaV3() {
  if (document.querySelector(`script[src="${RECAPTCHA_SCRIPT}"]`)) return;
  const script = document.createElement('script');
  script.src = RECAPTCHA_SCRIPT;
  script.async = true;
  script.defer = true;
  document.head.appendChild(script);
}

async function getRecaptchaV3Token(): Promise<string> {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const grecaptcha = (window as any).grecaptcha;
    if (grecaptcha) {
      try {
        const token = await new Promise<string>((resolve) => {
          grecaptcha.ready(() => {
            grecaptcha.execute(RECAPTCHA_SITE_KEY, { action: 'login' }).then(resolve).catch(() => resolve(''));
          });
        });
        if (token) return token;
      } catch {}
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return '';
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

const LogoHeader = styled(Link)`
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
  color: ${({ theme }) => theme.colors.text.primary};
  letter-spacing: 0.5px;
  margin-bottom: ${({ theme }) => theme.spacing.xs};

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

const StyledLink = styled(Link)`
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

const Divider = styled.div`
  display: flex;
  align-items: center;
  gap: 10px;
  margin: ${({ theme }) => theme.spacing.lg} 0 ${({ theme }) => theme.spacing.md};

  &::before, &::after {
    content: '';
    flex: 1;
    height: 1px;
    background: ${({ theme }) => theme.colors.border};
  }

  span {
    font-size: ${({ theme }) => theme.font.size.xs};
    color: ${({ theme }) => theme.colors.text.secondary};
    text-transform: uppercase;
    letter-spacing: 0.5px;
    font-weight: ${({ theme }) => theme.font.weight.semibold};
  }
`;

const QrButton = styled.button`
  width: 100%;
  padding: 14px;
  border-radius: ${({ theme }) => theme.radius.md};
  border: 1px solid ${({ theme }) => theme.colors.primary.echoBlue};
  background: ${({ theme }) => theme.colors.primary.echoBlue}10;
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  font-size: ${({ theme }) => theme.font.size.md};
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  transition: background 0.15s ease, filter 0.15s ease;

  &:hover {
    background: ${({ theme }) => theme.colors.primary.echoBlue}22;
    filter: brightness(1.04);
  }

  &:disabled {
    opacity: 0.55;
    cursor: not-allowed;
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

const InfoMsg = styled.div`
  background: ${({ theme }) => theme.colors.primary.echoBlue}10;
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  padding: 10px 14px;
  border-radius: ${({ theme }) => theme.radius.sm};
  font-size: ${({ theme }) => theme.font.size.sm};
  text-align: center;
  line-height: 1.4;
`;

const ForgotLink = styled.button`
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  display: block;
  text-align: center;
  margin: ${({ theme }) => theme.spacing.md} auto 0;
  font-size: ${({ theme }) => theme.font.size.sm};
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  font-weight: ${({ theme }) => theme.font.weight.medium};

  &:hover { text-decoration: underline; }
  &:disabled { color: ${({ theme }) => theme.colors.text.secondary}; cursor: not-allowed; }
`;

const AdminLink = styled.button`
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  display: block;
  text-align: center;
  margin: ${({ theme }) => theme.spacing.md} auto 0;
  font-size: ${({ theme }) => theme.font.size.sm};
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  font-weight: ${({ theme }) => theme.font.weight.medium};

  &:hover { text-decoration: underline; }
  &:disabled { color: ${({ theme }) => theme.colors.text.secondary}; cursor: not-allowed; }
`;

const RecaptchaNote = styled.p`
  text-align: center;
  font-size: 11px;
  color: ${({ theme }) => theme.colors.text.secondary};
  margin-top: ${({ theme }) => theme.spacing.md};
  opacity: 0.5;

  a {
    color: inherit;
    text-decoration: underline;
  }
`;



const fadeIn = keyframes`
  from { opacity: 0; }
  to   { opacity: 1; }
`;
const slideUp = keyframes`
  from { opacity: 0; transform: translateY(20px) scale(0.98); }
  to   { opacity: 1; transform: translateY(0)    scale(1); }
`;

const ModalBackdrop = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  backdrop-filter: blur(6px);
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: ${({ theme }) => theme.spacing.xl};
  animation: ${fadeIn} 0.25s ease;
`;

const Modal = styled.div`
  width: 100%;
  max-width: 420px;
  padding: ${({ theme }) => theme.spacing.xl};
  border-radius: ${({ theme }) => theme.radius.lg};
  background: ${({ theme }) => theme.colors.bg.card};
  box-shadow: ${({ theme }) => theme.shadow.lg};
  border: 1px solid ${({ theme }) => theme.colors.border};
  animation: ${slideUp} 0.32s ease;
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.md};

  @media (max-width: 480px) {
    padding: ${({ theme }) => theme.spacing.lg} ${({ theme }) => theme.spacing.md};
  }
`;

const ModalHeader = styled.div`
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing.md};
`;

const ModalTitle = styled.h3`
  font-size: ${({ theme }) => theme.font.size.xl};
  font-weight: ${({ theme }) => theme.font.weight.bold};
  color: ${({ theme }) => theme.colors.text.primary};
  margin: 0;
`;

const ModalClose = styled.button`
  background: none;
  border: none;
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
  color: ${({ theme }) => theme.colors.text.secondary};
  padding: 4px 8px;
  border-radius: ${({ theme }) => theme.radius.sm};
  transition: background 0.15s ease;
  &:hover {
    background: ${({ theme }) => theme.colors.bg.hover};
    color: ${({ theme }) => theme.colors.text.primary};
  }
`;

const ModalBody = styled.p`
  font-size: ${({ theme }) => theme.font.size.sm};
  color: ${({ theme }) => theme.colors.text.secondary};
  line-height: 1.5;
  margin: 0;
`;

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [requiresTotp, setRequiresTotp] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [serverError, setServerError] = useState('');
  const [loading, setLoading] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [qrScanMode, setQrScanMode] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  
  
  
  
  
  const [searchParams] = useSearchParams();
  const nextParam = searchParams.get('next');
  
  
  const postLoginRedirect = nextParam && !nextParam.startsWith('/login')
    ? nextParam
    : '/dashboard';

  useEffect(() => {
    loadRecaptchaV3();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError('');

    if (!username || !password) {
      setServerError('Please fill in all fields');
      return;
    }

    if (requiresTotp && !totpCode.trim()) {
      setServerError('Enter the code from your authenticator app.');
      return;
    }

    setLoading(true);
    try {
      const recaptchaToken = await getRecaptchaV3Token();
      const res = await fetch(
        apiUrl('/api/auth/login'),
        withDeviceHeaders({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            username: username.trim(),
            password: password.trim(),
            recaptcha_v3_token: recaptchaToken,
            ...(requiresTotp ? { totp_code: totpCode.trim() } : {}),
          }),
        }),
      );
      const data = await res.json();

      if (res.ok && data?.requires_totp === true) {
        setRequiresTotp(true);
        setTotpCode('');
        setServerError('');
        return;
      }

      if (!res.ok) {
        if (data?.requires_totp) setRequiresTotp(true);
        setServerError(data.error || 'Login failed');
        return;
      }

      login(data.user);
      if ((window.navigator as any).standalone) {
        window.location.href = postLoginRedirect;
      } else {
        navigate(postLoginRedirect);
      }
    } catch {
      setServerError('Connection error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const sessionParam = searchParams.get('session');

  if (sessionParam) {
    return <GuestPairPanel />;
  }

  if (qrScanMode) {
    return <QrScanPanel onClose={() => setQrScanMode(false)} />;
  }

  return (
    <Wrapper>
      <Card>
        <LogoHeader to="/">
          <LogoImg src="/echoza-logo.svg" alt="" />
          Echoza
        </LogoHeader>
        <Title>Welcome back</Title>
        <Subtitle>Good to see you again. Enter your details to get back in.</Subtitle>
        <Form onSubmit={handleSubmit}>
          {serverError && <ErrorMsg>{serverError}</ErrorMsg>}
          {requiresTotp ? (
            <>
              <InfoMsg>
                Enter the 6-digit code from your authenticator app, or one of your backup codes.
              </InfoMsg>
              <Input
                label="Authenticator code"
                placeholder="6-digit code or backup code"
                value={totpCode}
                onChange={setTotpCode}
                disabled={loading}
                autoFocus
              />
              <Button type="submit" fullWidth disabled={loading}>
                {loading ? 'Checking...' : 'Verify and log in'}
              </Button>
              <ForgotLink
                type="button"
                onClick={() => {
                  setRequiresTotp(false);
                  setTotpCode('');
                  setServerError('');
                }}
                disabled={loading}
              >
                Use a different account
              </ForgotLink>
            </>
          ) : (
            <>
              <Input
                label="Username"
                placeholder="Enter your username"
                value={username}
                onChange={setUsername}
                disabled={loading}
              />
              <PasswordInput
                label="Password"
                placeholder="Enter your password"
                value={password}
                onChange={setPassword}
                disabled={loading}
              />
              <Button type="submit" fullWidth disabled={loading}>
                {loading ? 'Signing in...' : 'Log in'}
              </Button>
            </>
          )}
        </Form>
        <ForgotLink
          type="button"
          onClick={() => setForgotOpen(true)}
          disabled={loading}
        >
          Forgot password?
        </ForgotLink>

        <Divider><span>or</span></Divider>

        <QrButton
          type="button"
          onClick={() => setQrScanMode(true)}
          disabled={loading}
        >
          <FiCamera />
          Scan QR code to log in
        </QrButton>

        <StyledLink to="/signup">New here? Create an account</StyledLink>
        <AdminLink type="button" onClick={() => setAdminOpen(true)} disabled={loading}>
          Admin? Click Here.
        </AdminLink>
        <RecaptchaNote>
          This site is protected by reCAPTCHA and the Google{' '}
          <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>
          {' '}and{' '}
          <a href="https://policies.google.com/terms" target="_blank" rel="noopener noreferrer">Terms of Service</a>
          {' '}apply.
        </RecaptchaNote>
      </Card>
      {forgotOpen && (
        <ForgotPasswordModal
          onClose={() => setForgotOpen(false)}
          onSuccess={(user) => {
            login(user);
            setForgotOpen(false);
            if ((window.navigator as any).standalone) {
              window.location.href = postLoginRedirect;
            } else {
              navigate(postLoginRedirect);
            }
          }}
        />
      )}
      {adminOpen && (
        <AdminModal
          onClose={() => setAdminOpen(false)}
          onSuccess={(user) => {
            login(user);
            setAdminOpen(false);
            if ((window.navigator as any).standalone) {
              window.location.href = '/dashboard';
            } else {
              navigate('/dashboard');
            }
          }}
        />
      )}
    </Wrapper>
  );
}

















type ForgotStep =
  | { kind: 'enter-username' }
  | { kind: 'enter-code'; username: string }
  | { kind: 'enter-authenticator'; username: string }
  | { kind: 'enter-new-password'; username: string; code: string }
  | { kind: 'submitting'; username: string; code: string };

function ForgotPasswordModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: (user: any) => void;
}) {
  const [step, setStep] = useState<ForgotStep>({ kind: 'enter-username' });
  const [username, setUsername] = useState('');
  const [code, setCode] = useState('');
  const [authenticatorCode, setAuthenticatorCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [stepError, setStepError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setStepError('');
    const cleanUsername = username.trim();
    if (!cleanUsername) {
      setStepError('Please enter your username.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/auth/forgot-password/send-code'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: cleanUsername }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setStepError(data?.error || 'Could not send code. Please try again.');
        return;
      }
      setCode('');
      if (data?.method === 'authenticator') {
        setAuthenticatorCode('');
        setNewPassword('');
        setConfirmPassword('');
        setStep({ kind: 'enter-authenticator', username: cleanUsername });
        return;
      }
      setStep({ kind: 'enter-code', username: cleanUsername });
    } catch {
      setStepError('Connection error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setStepError('');
    if (step.kind !== 'enter-code') return;
    const cleanCode = code.trim();
    const compactCode = cleanCode.replace(/[^a-zA-Z0-9]/g, '');
    const isOtp = /^\d{6}$/.test(cleanCode);
    const isBackup = compactCode.length === 8 && /^[a-zA-Z0-9]+$/.test(compactCode);
    if (!isOtp && !isBackup) {
      setStepError('Enter the 6-digit code from your email or authenticator app, or a backup code.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/auth/forgot-password/verify-code'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: step.username, code: cleanCode, verify_only: true }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.success !== true) {
        setStepError(
          data?.error === 'invalid_or_expired_code'
            ? 'That code is invalid or expired.'
            : (data?.error || 'Could not verify the code. Please try again.'),
        );
        return;
      }
      setStep({ kind: 'enter-new-password', username: step.username, code: cleanCode });
    } catch {
      setStepError('Connection error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setStepError('');
    if (step.kind !== 'enter-new-password') return;
    if (newPassword.length < 8) {
      setStepError('Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setStepError('Passwords do not match.');
      return;
    }
    const fromStep = step;
    setLoading(true);
    setStep({ kind: 'submitting', username: fromStep.username, code: fromStep.code });
    try {
      const res = await fetch(apiUrl('/api/auth/forgot-password/verify-code'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: fromStep.username,
          code: fromStep.code,
          new_password: newPassword.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.user) {
        onSuccess(data.user);
        return;
      }
      setCode('');
      setNewPassword('');
      setConfirmPassword('');
      setStep({ kind: 'enter-code', username: fromStep.username });
      setStepError(
        data?.error === 'invalid_or_expired_code'
          ? 'That code is invalid or expired.'
          : (data?.error || 'Could not reset password. Please try again.'),
      );
    } catch {
      setCode('');
      setNewPassword('');
      setConfirmPassword('');
      setStep({ kind: 'enter-code', username: fromStep.username });
      setStepError('Connection error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetWithAuthenticator = async (e: React.FormEvent) => {
    e.preventDefault();
    setStepError('');
    if (step.kind !== 'enter-authenticator') return;
    const cleanCode = authenticatorCode.trim();
    const compactCode = cleanCode.replace(/[^a-zA-Z0-9]/g, '');
    const isTotp = /^\d{6}$/.test(cleanCode);
    const isBackup = compactCode.length === 8 && /^[a-zA-Z0-9]+$/.test(compactCode);
    if (!isTotp && !isBackup) {
      setStepError('Enter the 6-digit code from your app or one of your backup codes.');
      return;
    }
    if (newPassword.length < 8) {
      setStepError('Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setStepError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/auth/forgot-password/reset-with-authenticator'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: step.username,
          code: cleanCode,
          new_password: newPassword.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.user) {
        onSuccess(data.user);
        return;
      }
      setStepError(
        data?.error === 'invalid_or_expired_code'
          ? 'That code is invalid or expired. Check the code in your app and try again.'
          : (data?.error || 'Could not reset password. Please try again.'),
      );
    } catch {
      setStepError('Connection error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const isFinalStep = step.kind === 'submitting';
  const busy = loading || isFinalStep;

  return (
    <ModalBackdrop onClick={(e) => {
      if (e.target === e.currentTarget && !busy) onClose();
    }}>
      <Modal role="dialog" aria-modal="true" aria-labelledby="forgot-title">
        <ModalHeader>
          <ModalTitle id="forgot-title">Reset Password</ModalTitle>
          <ModalClose type="button" onClick={onClose} aria-label="Close forgot password dialog">×</ModalClose>
        </ModalHeader>

        {step.kind === 'enter-username' && (
          <form onSubmit={handleSendCode} style={{ display: 'contents' }}>
            <ModalBody>
              Enter your username. If your account has an email, we'll send a
              6-digit code. If you set up an authenticator app, you can enter a
              code from the app instead.
            </ModalBody>
            {stepError && <ErrorMsg>{stepError}</ErrorMsg>}
            <Input
              label="Username"
              placeholder="Enter your username"
              value={username}
              onChange={setUsername}
              disabled={busy}
              autoFocus
            />
            <Button type="submit" fullWidth disabled={busy}>
              {loading ? 'Sending...' : 'Send code'}
            </Button>
          </form>
        )}

        {step.kind === 'enter-code' && (
          <form onSubmit={handleVerifyCode} style={{ display: 'contents' }}>
            <InfoMsg>
              If that account has an email, a code was sent. Enter the 6-digit
              code from your email. If you set up an authenticator app, you can
              enter its code or a backup code instead.
            </InfoMsg>
            {stepError && <ErrorMsg>{stepError}</ErrorMsg>}
            <Input
              label="Code"
              placeholder="Email code, app code, or backup code"
              value={code}
              onChange={setCode}
              disabled={busy}
              autoFocus
            />
            <Button type="submit" fullWidth disabled={busy}>
              {loading ? 'Checking...' : 'Verify code'}
            </Button>
          </form>
        )}

        {step.kind === 'enter-authenticator' && (
          <form onSubmit={handleResetWithAuthenticator} style={{ display: 'contents' }}>
            <InfoMsg>
              Enter the 6-digit code from your authenticator app, or one of your
              backup codes. Then choose a new password of at least 8 characters.
              Your other devices will be signed out.
            </InfoMsg>
            {stepError && <ErrorMsg>{stepError}</ErrorMsg>}
            <Input
              label="Authenticator code"
              placeholder="6-digit code or backup code"
              value={authenticatorCode}
              onChange={setAuthenticatorCode}
              disabled={busy}
              autoFocus
            />
            <PasswordInput
              label="New Password"
              placeholder="At least 8 characters"
              value={newPassword}
              onChange={setNewPassword}
              disabled={busy}
            />
            <PasswordInput
              label="Confirm Password"
              placeholder="Type it again"
              value={confirmPassword}
              onChange={setConfirmPassword}
              disabled={busy}
            />
            <Button type="submit" fullWidth disabled={busy}>
              {loading ? 'Updating...' : 'Change Password'}
            </Button>
          </form>
        )}

        {(step.kind === 'enter-new-password' || step.kind === 'submitting') && (
          <form onSubmit={handleResetPassword} style={{ display: 'contents' }}>
            <InfoMsg>
              Code verified. Choose a new password — at least 8 characters.
              Your other devices will be signed out.
            </InfoMsg>
            {stepError && <ErrorMsg>{stepError}</ErrorMsg>}
            <PasswordInput
              label="New Password"
              placeholder="At least 8 characters"
              value={newPassword}
              onChange={setNewPassword}
              disabled={busy}
              autoFocus
            />
            <PasswordInput
              label="Confirm Password"
              placeholder="Type it again"
              value={confirmPassword}
              onChange={setConfirmPassword}
              disabled={busy}
            />
            <Button type="submit" fullWidth disabled={busy}>
              {isFinalStep ? 'Updating...' : 'Change Password'}
            </Button>
          </form>
        )}
      </Modal>
    </ModalBackdrop>
  );
}

interface AdminAccount {
  id: string;
  username: string;
  avatar: string;
  last_sign_in_at: string | null;
  created_at: string | null;
  is_system: boolean;
}

type AdminStep =
  | { kind: 'enter-secret' }
  | { kind: 'search' };

const AdminOverlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 999;
  animation: fadeIn 0.2s ease;
`;

const AdminModalBox = styled.div`
  width: 440px;
  max-width: 92vw;
  max-height: 80vh;
  background: ${({ theme }) => theme.colors.bg.card};
  border-radius: ${({ theme }) => theme.radius.lg};
  box-shadow: ${({ theme }) => theme.shadow.lg};
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: fadeIn 0.3s ease;
`;

const AdminHeader = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: ${({ theme }) => theme.spacing.lg};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border};
`;

const AdminTitle = styled.h3`
  font-size: ${({ theme }) => theme.font.size.lg};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.colors.text.primary};
`;

const AdminCloseBtn = styled.button`
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 18px;

  &:hover {
    background: ${({ theme }) => theme.colors.bg.hover};
  }
`;

const AdminSearchSection = styled.div`
  padding: ${({ theme }) => theme.spacing.md};
  border-bottom: 1px solid ${({ theme }) => theme.colors.border};
`;

const AdminSearchInput = styled.input`
  width: 100%;
  padding: 10px 14px;
  border-radius: ${({ theme }) => theme.radius.md};
  background: ${({ theme }) => theme.colors.bg.input};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: ${({ theme }) => theme.font.size.sm};

  &::placeholder {
    color: ${({ theme }) => theme.colors.secondary.warmGray};
  }
`;

const AdminUserList = styled.div`
  flex: 1;
  overflow-y: auto;
  padding: ${({ theme }) => theme.spacing.sm};
`;

const AdminUserItem = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.md};
  padding: ${({ theme }) => theme.spacing.md};
  border-radius: ${({ theme }) => theme.radius.md};
  cursor: pointer;
  transition: all ${({ theme }) => theme.transition};

  &:hover {
    background: ${({ theme }) => theme.colors.bg.hover};
  }
`;

const AdminUserInfo = styled.div`
  flex: 1;
  min-width: 0;
`;

const AdminUserName = styled.span`
  font-size: ${({ theme }) => theme.font.size.sm};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.colors.text.primary};
`;

const AdminUserStatus = styled.span`
  font-size: ${({ theme }) => theme.font.size.xs};
  color: ${({ theme }) => theme.colors.text.secondary};
  margin-left: 8px;
`;

const AdminSystemBadge = styled.span`
  flex-shrink: 0;
  font-size: ${({ theme }) => theme.font.size.xs};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.colors.primary.echoGreen};
  border: 1px solid ${({ theme }) => theme.colors.primary.echoGreen}55;
  padding: 2px 8px;
  border-radius: 999px;
`;

const AdminDeleteBtn = styled.button`
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: ${({ theme }) => theme.radius.sm};
  background: transparent;
  color: ${({ theme }) => theme.colors.text.secondary};
  font-size: 14px;
  border: none;
  cursor: pointer;
  transition: all 0.15s ease;

  &:hover {
    background: ${({ theme }) => theme.colors.danger}22;
    color: ${({ theme }) => theme.colors.danger};
  }
`;

const AdminConfirmActions = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
`;

const AdminConfirmBtn = styled.button<{ $danger?: boolean }>`
  padding: 3px 10px;
  font-size: 12px;
  font-weight: 600;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1px solid ${({ theme }) => theme.colors.border};
  background: ${({ $danger, theme }) => ($danger ? theme.colors.danger : theme.colors.bg.card)};
  color: ${({ $danger, theme }) => ($danger ? '#fff' : theme.colors.text.primary)};
  cursor: pointer;

  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;

const AdminUnlockSection = styled.div`
  padding: ${({ theme }) => theme.spacing.lg};
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.md};
`;

const AdminEmpty = styled.p`
  text-align: center;
  color: ${({ theme }) => theme.colors.text.secondary};
  padding: ${({ theme }) => theme.spacing.xl};
  font-size: ${({ theme }) => theme.font.size.sm};
`;

function AdminModal({
  onClose,
  onSuccess,
}: {
  onClose: () => void;
  onSuccess: (user: any) => void;
}) {
  const [step, setStep] = useState<AdminStep>({ kind: 'enter-secret' });
  const [secret, setSecret] = useState('');
  const [adminToken, setAdminToken] = useState('');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<AdminAccount[]>([]);
  const [stepError, setStepError] = useState('');
  const [loading, setLoading] = useState(false);
  const searchSeqRef = useRef(0);
  const [searchPending, setSearchPending] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const handleDelete = async (userId: string) => {
    setStepError('');
    setDeletingId(userId);
    try {
      const res = await fetch(apiUrl('/api/admin/delete'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ userId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStepError(data?.error || 'Failed to delete account');
        return;
      }
      setResults(prev => prev.filter(a => a.id !== userId));
      setDeleteConfirmId(null);
    } catch {
      setStepError('Connection error.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setStepError('');
    if (!secret.trim()) {
      setStepError('Enter the secret word.');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/admin/unlock'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret: secret.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data?.admin_token) {
        setStepError(data?.error || 'Access denied');
        return;
      }
      setAdminToken(data.admin_token);
      setStep({ kind: 'search' });
      setStepError('');
    } catch {
      setStepError('Connection error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (step.kind !== 'search' || !adminToken) return;
    const seq = ++searchSeqRef.current;
    const q = search.trim();
    if (!q) {
      setResults([]);
      setLoading(false);
      setSearchPending(false);
      return;
    }
    setSearchPending(true);
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(apiUrl(`/api/admin/search?q=${encodeURIComponent(q)}`), {
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        const data = await res.json();
        if (seq !== searchSeqRef.current) return;
        if (!res.ok) {
          setStepError(data?.error || 'Search failed');
          setResults([]);
          return;
        }
        setResults(Array.isArray(data) ? data : []);
        setStepError('');
      } catch {
        if (seq !== searchSeqRef.current) return;
        setStepError('Connection error. Please try again.');
        setResults([]);
      } finally {
        if (seq === searchSeqRef.current) {
          setLoading(false);
          setSearchPending(false);
        }
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [step.kind, adminToken, search]);

  const handleAccess = async (account: AdminAccount) => {
    setStepError('');
    setLoading(true);
    try {
      const res = await fetch(apiUrl('/api/admin/access'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ userId: account.id }),
      });
      const data = await res.json();
      if (!res.ok || !data?.user) {
        setStepError(data?.error || 'Could not access account');
        return;
      }
      onSuccess(data.user);
    } catch {
      setStepError('Connection error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (iso: string | null) => {
    if (!iso) return 'Never';
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  };

  return (
    <AdminOverlay onClick={onClose}>
      <AdminModalBox onClick={e => e.stopPropagation()}>
        <AdminHeader>
          <AdminTitle>Echoza Admin</AdminTitle>
          <AdminCloseBtn onClick={onClose}>
            <FiX />
          </AdminCloseBtn>
        </AdminHeader>

        {step.kind === 'enter-secret' && (
          <form onSubmit={handleUnlock} style={{ display: 'contents' }}>
            <AdminUnlockSection>
              <AdminEmpty>Enter the secret word to access the account manager.</AdminEmpty>
              {stepError && <ErrorMsg>{stepError}</ErrorMsg>}
              <Input
                label="Secret word"
                placeholder="••••••••"
                type="password"
                value={secret}
                onChange={setSecret}
                disabled={loading}
                autoFocus
              />
              <Button type="submit" fullWidth disabled={loading}>
                {loading ? 'Unlocking...' : 'Unlock'}
              </Button>
            </AdminUnlockSection>
          </form>
        )}

        {step.kind === 'search' && (
          <>
            <AdminSearchSection>
              <AdminSearchInput
                placeholder="Search accounts..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                autoFocus
              />
            </AdminSearchSection>

            <AdminUserList>
              {results.length === 0 ? (
                <AdminEmpty>
                  {search.trim()
                    ? (searchPending || loading ? 'Searching...' : 'No accounts found')
                    : 'Type to search for accounts'}
                </AdminEmpty>
              ) : (
                results.map(account => (
                  <AdminUserItem key={account.id} onClick={() => handleAccess(account)}>
                    <Avatar username={account.username} src={account.avatar} size={36} />
                    <AdminUserInfo>
                      <AdminUserName>{account.username}</AdminUserName>
                      <AdminUserStatus>Last seen {formatDate(account.last_sign_in_at)}</AdminUserStatus>
                    </AdminUserInfo>
                    {account.is_system && <AdminSystemBadge>System</AdminSystemBadge>}
                    {!account.is_system && (
                      deleteConfirmId === account.id ? (
                        <AdminConfirmActions onClick={e => e.stopPropagation()}>
                          <AdminConfirmBtn
                            $danger
                            disabled={deletingId === account.id}
                            onClick={() => handleDelete(account.id)}
                          >
                            {deletingId === account.id ? '...' : 'Yes'}
                          </AdminConfirmBtn>
                          <AdminConfirmBtn onClick={() => setDeleteConfirmId(null)}>No</AdminConfirmBtn>
                        </AdminConfirmActions>
                      ) : (
                        <AdminDeleteBtn
                          type="button"
                          title="Delete account"
                          onClick={e => { e.stopPropagation(); setDeleteConfirmId(account.id); }}
                        >
                          <FiTrash2 />
                        </AdminDeleteBtn>
                      )
                    )}
                  </AdminUserItem>
                ))
              )}
            </AdminUserList>
          </>
        )}
      </AdminModalBox>
    </AdminOverlay>
  );
}
