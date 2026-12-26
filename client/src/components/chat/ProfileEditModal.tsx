import { useState, useRef, useCallback, useEffect } from 'react';
import styled from 'styled-components';
import { Avatar, Button, Input } from '../common';
import { FiX, FiCamera, FiCheck } from 'react-icons/fi';
import { apiUrl } from '../../utils/api';
import { getEmailError as emailFormatError } from '../../utils/validateEmail';

interface ProfileEditModalProps {
  currentUsername: string;
  currentAvatar: string;
  currentEmail: string;
  socket: any;
  onClose: () => void;
  onUpdate: (newUsername: string, newAvatar: string) => void;
}

const Overlay = styled.div`
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 999;
  animation: fadeIn 0.2s ease;
`;

const Modal = styled.div`
  width: 380px;
  max-width: 92vw;
  background: ${({ theme }) => theme.colors.bg.card};
  border-radius: ${({ theme }) => theme.radius.lg};
  box-shadow: ${({ theme }) => theme.shadow.lg};
  padding: ${({ theme }) => theme.spacing.xl};
  animation: fadeIn 0.3s ease;
`;

const Header = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: ${({ theme }) => theme.spacing.lg};
`;

const Title = styled.h3`
  font-size: ${({ theme }) => theme.font.size.lg};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  color: ${({ theme }) => theme.colors.text.primary};
`;

const CloseBtn = styled.button`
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

const AvatarSection = styled.div`
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: ${({ theme }) => theme.spacing.lg};
`;

const ChangePhotoBtn = styled.button`
  margin-top: ${({ theme }) => theme.spacing.sm};
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 6px 14px;
  border-radius: ${({ theme }) => theme.radius.pill};
  border: 1px solid ${({ theme }) => theme.colors.border};
  background: ${({ theme }) => theme.colors.bg.input};
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: ${({ theme }) => theme.font.nunito};
  font-size: ${({ theme }) => theme.font.size.sm};
  font-weight: ${({ theme }) => theme.font.weight.semibold};
  transition: background 0.15s ease;

  &:hover {
    background: ${({ theme }) => theme.colors.bg.hover};
  }
`;

const HiddenInput = styled.input`
  display: none;
`;

const Form = styled.div`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.md};
`;

const Footer = styled.div`
  display: flex;
  justify-content: flex-end;
  gap: ${({ theme }) => theme.spacing.sm};
  margin-top: ${({ theme }) => theme.spacing.lg};
`;

const SuccessMsg = styled.div`
  background: ${({ theme }) => theme.colors.secondary.mintGlow}20;
  color: ${({ theme }) => theme.colors.secondary.mintGlow};
  padding: 10px 14px;
  border-radius: ${({ theme }) => theme.radius.sm};
  font-size: ${({ theme }) => theme.font.size.sm};
  text-align: center;
`;

const CROP_SIZE = 280;

const CropOverlay = styled.div`
  position: fixed;
  inset: 0;
  z-index: 1001;
  background: rgba(0, 0, 0, 0.85);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  animation: fadeIn 0.2s ease;
`;

const CropContainer = styled.div`
  width: ${CROP_SIZE}px;
  height: ${CROP_SIZE}px;
  position: relative;
  border-radius: 50%;
  overflow: hidden;
  cursor: grab;
  touch-action: none;
  box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.55);

  &:active {
    cursor: grabbing;
  }
`;

const CropImage = styled.img<{ $x: number; $y: number; $dw: number; $dh: number }>`
  position: absolute;
  left: ${({ $x }) => $x}px;
  top: ${({ $y }) => $y}px;
  width: ${({ $dw }) => $dw}px;
  height: ${({ $dh }) => $dh}px;
  max-width: none;
  max-height: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
`;

const GridOverlay = styled.div`
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;

  &::before, &::after {
    content: '';
    position: absolute;
    background: rgba(255, 255, 255, 0.3);
  }

  &::before {
    left: 50%;
    top: 0;
    bottom: 0;
    width: 1px;
    transform: translateX(-0.5px);
  }

  &::after {
    top: 50%;
    left: 0;
    right: 0;
    height: 1px;
    transform: translateY(-0.5px);
  }
`;

const CropRing = styled.div`
  position: absolute;
  inset: -1px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.7);
  pointer-events: none;
`;

const CropControls = styled.div`
  position: relative;
  z-index: 1;
  display: flex;
  gap: 20px;
  margin-top: 24px;
`;

const ZoomSlider = styled.input`
  width: ${CROP_SIZE}px;
  max-width: 90vw;
  margin-top: 18px;
  -webkit-appearance: none;
  appearance: none;
  height: 4px;
  border-radius: 2px;
  position: relative;
  z-index: 1;
  background: rgba(255, 255, 255, 0.3);
  outline: none;

  &::-webkit-slider-thumb {
    -webkit-appearance: none;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: white;
    cursor: pointer;
    box-shadow: 0 1px 4px rgba(0,0,0,0.3);
  }

  &::-moz-range-thumb {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: white;
    cursor: pointer;
    border: none;
    box-shadow: 0 1px 4px rgba(0,0,0,0.3);
  }
`;

const PreviewLabel = styled.p`
  position: relative;
  z-index: 1;
  color: rgba(255, 255, 255, 0.6);
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 1px;
  margin-top: 20px;
  margin-bottom: 8px;
  text-align: center;
`;

const PreviewCanvas = styled.canvas`
  position: relative;
  z-index: 1;
  width: 72px;
  height: 72px;
  border-radius: 50%;
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.25);
  flex-shrink: 0;
`;

const CropTitle = styled.p`
  position: relative;
  z-index: 1;
  color: white;
  font-size: 16px;
  font-weight: 600;
  margin-bottom: 20px;
  text-align: center;
`;

const LOCKED_USERNAMES = ['Arnav_Echoza', 'Adi'];

export default function ProfileEditModal({
  currentUsername,
  currentAvatar,
  currentEmail,
  socket,
  onClose,
  onUpdate,
}: ProfileEditModalProps) {
  const isLocked = LOCKED_USERNAMES.includes(currentUsername);
  const [username, setUsername] = useState(currentUsername);
  const [avatar, setAvatar] = useState(currentAvatar);
  const [email, setEmail] = useState(currentEmail || '');
  const [emailError, setEmailError] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    fetch(apiUrl('/api/users/me'), {
      credentials: 'same-origin',
    })
      .then(r => r.json())
      .then(d => {
        if (d?.email !== undefined) setEmail(d.email || '');
      })
      .catch(() => {});
  }, []);
  const [success, setSuccess] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const validate = (val: string) => {
    setUsername(val);
    if (val && !/^[a-zA-Z0-9_]{3,20}$/.test(val)) {
      setError('3-20 characters (letters, numbers, underscores, no spaces)');
    } else {
      setError('');
    }
  };

  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [cropX, setCropX] = useState(0);
  const [cropY, setCropY] = useState(0);
  const [cropScale, setCropScale] = useState(1);
  const [minCropScale, setMinCropScale] = useState(1);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; imgX: number; imgY: number }>({ startX: 0, startY: 0, imgX: 0, imgY: 0 });
  const cropImgRef = useRef<HTMLImageElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!cropSrc || !cropImgRef.current || !previewCanvasRef.current) return;

    const img = cropImgRef.current;
    const viewSize = CROP_SIZE;
    const imgW = img.naturalWidth;
    const imgH = img.naturalHeight;
    const scale = cropScale;

    const offsetX = -cropX / scale;
    const offsetY = -cropY / scale;
    const cropSide = viewSize / scale;

    const clampedX = Math.max(0, Math.min(offsetX, imgW - cropSide));
    const clampedY = Math.max(0, Math.min(offsetY, imgH - cropSide));

    const previewSize = 72;
    const canvas = previewCanvasRef.current;
    canvas.width = previewSize;
    canvas.height = previewSize;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, previewSize, previewSize);
    ctx.drawImage(img, clampedX, clampedY, cropSide, cropSide, 0, 0, previewSize, previewSize);
  }, [cropSrc, cropX, cropY, cropScale]);

  const finishCrop = useCallback(() => {
    if (!cropSrc || !cropImgRef.current) return;

    const img = cropImgRef.current;
    const viewSize = CROP_SIZE;
    const imgW = img.naturalWidth;
    const imgH = img.naturalHeight;
    const scale = cropScale;

    const offsetX = -cropX / scale;
    const offsetY = -cropY / scale;
    const cropSide = viewSize / scale;

    const clampedX = Math.max(0, Math.min(offsetX, imgW - cropSide));
    const clampedY = Math.max(0, Math.min(offsetY, imgH - cropSide));

    const outSize = 240;
    const canvas = document.createElement('canvas');
    canvas.width = outSize;
    canvas.height = outSize;
    const ctx = canvas.getContext('2d')!;

    ctx.drawImage(img, clampedX, clampedY, cropSide, cropSide, 0, 0, outSize, outSize);

    setAvatar(canvas.toDataURL('image/jpeg', 0.8));
    setCropSrc(null);
  }, [cropSrc, cropX, cropY, cropScale]);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const src = reader.result as string;
      const img = new Image();
      img.onload = () => {
        cropImgRef.current = img;
        const viewSize = CROP_SIZE;
        const coverScale = Math.max(viewSize / img.naturalWidth, viewSize / img.naturalHeight);
        const minScale = coverScale;
        const initScale = coverScale * 1.1;
        const displayW = img.naturalWidth * initScale;
        const displayH = img.naturalHeight * initScale;
        setMinCropScale(minScale);
        setCropScale(initScale);
        setCropX((displayW - viewSize) / -2);
        setCropY((displayH - viewSize) / -2);
        setCropSrc(src);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);

    e.target.value = '';
  };

  const onCropPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    setDragging(true);
    dragRef.current = { startX: e.clientX, startY: e.clientY, imgX: cropX, imgY: cropY };
  };

  const onCropPointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setCropX(dragRef.current.imgX + dx);
    setCropY(dragRef.current.imgY + dy);
  };

  const onCropPointerUp = () => {
    setDragging(false);
  };

  const handleZoom = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newScale = parseFloat(e.target.value);
    const viewSize = CROP_SIZE;
    const prevDisplayW = cropImgRef.current!.naturalWidth * cropScale;
    const prevDisplayH = cropImgRef.current!.naturalHeight * cropScale;
    const newDisplayW = cropImgRef.current!.naturalWidth * newScale;
    const newDisplayH = cropImgRef.current!.naturalHeight * newScale;

    const cx = viewSize / 2 - cropX;
    const cy = viewSize / 2 - cropY;
    const fracX = cx / prevDisplayW;
    const fracY = cy / prevDisplayH;

    setCropScale(newScale);
    setCropX(viewSize / 2 - fracX * newDisplayW);
    setCropY(viewSize / 2 - fracY * newDisplayH);
  };

  const cancelCrop = () => {
    setCropSrc(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const validateEmail = (val: string) => {
    setEmail(val);
    setEmailError(emailFormatError(val) || '');
  };

  const handleSave = () => {
    if (!socket || error || emailError || !username) return;
    const emailErr = emailFormatError(email);
    if (emailErr) {
      setEmailError(emailErr);
      return;
    }
    setSaving(true);

    socket.emit('profile:update', { username, avatar, email: email.trim() });

    socket.once('profile:updateResult', (result: { success?: boolean; error?: string; username?: string }) => {
      setSaving(false);

      if (result.error) {
        setError(result.error);
        return;
      }

      setSuccess(true);
      onUpdate(result.username || username, avatar);
      setTimeout(onClose, 1000);
    });
  };

  return (
    <>
      {cropSrc && (
        <CropOverlay onClick={e => e.stopPropagation()}>
          <CropTitle>Drag to position your photo</CropTitle>
          <CropContainer
            onPointerDown={onCropPointerDown}
            onPointerMove={onCropPointerMove}
            onPointerUp={onCropPointerUp}
            onPointerLeave={onCropPointerUp}
          >
            <CropImage
              src={cropSrc || undefined}
              $x={cropX}
              $y={cropY}
              $dw={(cropImgRef.current?.naturalWidth || CROP_SIZE) * cropScale}
              $dh={(cropImgRef.current?.naturalHeight || CROP_SIZE) * cropScale}
            />
            <GridOverlay />
            <CropRing />
          </CropContainer>
          <ZoomSlider
            type="range"
            min={minCropScale}
            max={minCropScale * 2.5}
            step={(minCropScale * 1.5) / 100}
            value={cropScale}
            onChange={handleZoom}
          />
          <PreviewLabel>Preview</PreviewLabel>
          <PreviewCanvas ref={previewCanvasRef} />
          <CropControls>
            <Button variant="secondary" onClick={cancelCrop}>Cancel</Button>
            <Button onClick={finishCrop}>
              <FiCheck style={{ marginRight: 4 }} /> Apply
            </Button>
          </CropControls>
        </CropOverlay>
      )}

      <Overlay onClick={onClose}>
        <Modal onClick={e => e.stopPropagation()}>
        <Header>
          <Title>Edit Profile</Title>
          <CloseBtn onClick={onClose}>
            <FiX />
          </CloseBtn>
        </Header>

        <AvatarSection>
          <Avatar username={username} src={avatar} size={72} />
          <ChangePhotoBtn onClick={() => fileInputRef.current?.click()}>
            <FiCamera /> Change photo
          </ChangePhotoBtn>
        </AvatarSection>

        <HiddenInput ref={fileInputRef} type="file" accept="image/*" onChange={handlePhotoChange} />

        <Form>
          {success && <SuccessMsg>Profile updated!</SuccessMsg>}
          <Input
            label="Username"
            placeholder="3-20 chars, no spaces"
            value={username}
            onChange={validate}
            error={error}
            disabled={isLocked}
          />
          <Input
            label="Email (for password recovery)"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={validateEmail}
            error={emailError}
          />
        </Form>

        <Footer>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving || !!error || !!emailError}>
            {saving ? 'Saving...' : 'Save'}
          </Button>
        </Footer>
      </Modal>
    </Overlay>
    </>
  );
}
