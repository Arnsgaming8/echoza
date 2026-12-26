import { useState, useRef, useEffect } from 'react';
import styled from 'styled-components';
import { FiSend, FiPaperclip, FiX, FiFile, FiImage, FiVideo, FiTrash2, FiCheck, FiMic, FiSquare } from 'react-icons/fi';

interface Attachment {
  file: File;
  preview?: string;
  type: 'image' | 'video' | 'audio' | 'file';
}

interface ChatInputProps {
  onSend: (content: string, attachments?: Attachment[]) => void;
  onTypingStart: () => void;
  onTypingStop: () => void;
  disabled?: boolean;
  deleteMode?: boolean;
  selectedCount?: number;
  onToggleDeleteMode?: () => void;
  onDeleteSelected?: () => void;
}



const MAX_FILE_SIZES: Record<string, number> = {
  video: 15 * 1024 * 1024,
  image: 2 * 1024 * 1024,
  audio: 3 * 1024 * 1024,
  file: 2 * 1024 * 1024,
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parseDataImageUrl(text: string): { mime: string; buf: ArrayBuffer } | null {
  const m = text.replace(/[\u200B-\u200D\uFEFF]/g, '').match(/data:(image\/[\w+.-]+);base64,([A-Za-z0-9+\/=\s]+)/);
  if (!m) return null;
  const mime = m[1];
  const b64 = m[2].replace(/\s+/g, '');
  if (b64.length < 8) return null;
  try {
    const bin = atob(b64);
    const buf = new ArrayBuffer(bin.length);
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { mime, buf };
  } catch {
    return null;
  }
}

function dataImageAttachment(text: string): { att: Attachment } | { tooLarge: number } | null {
  const parsed = parseDataImageUrl(text);
  if (!parsed) return null;
  const mime = parsed.mime;
  const ext = mime.split('/')[1] === 'jpeg' ? 'jpg' : mime.split('/')[1];
  const file = new File([parsed.buf], `pasted-image.${ext}`, { type: mime });
  const maxSize = MAX_FILE_SIZES['image'];
  if (file.size > maxSize) return { tooLarge: file.size };
  return { att: { file, preview: URL.createObjectURL(file), type: 'image' } };
}

async function compressImageFile(file: File): Promise<File | null> {
  const maxSize = MAX_FILE_SIZES['image'];
  if (file.size <= maxSize) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    let w = bitmap.width;
    let h = bitmap.height;
    let quality = 0.9;
    let lastBlob: Blob | null = null;
    for (let round = 0; round < 8; round++) {
      canvas.width = Math.max(1, Math.round(w));
      canvas.height = Math.max(1, Math.round(h));
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      lastBlob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (lastBlob && lastBlob.size <= maxSize) {
        bitmap.close();
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
        return new File([lastBlob], `${baseName}.jpg`, { type: 'image/jpeg' });
      }
      if (quality > 0.3) {
        quality = Math.max(0.3, quality - 0.2);
      } else {
        w *= 0.8;
        h *= 0.8;
      }
    }
    bitmap.close();
    if (lastBlob && lastBlob.size <= maxSize) {
      return new File([lastBlob], 'image.jpg', { type: 'image/jpeg' });
    }
    return null;
  } catch {
    return null;
  }
}

const Wrapper = styled.div`
  display: flex;
  flex-direction: column;
  border-top: 1.5px solid ${({ theme }) => theme.colors.border};
  background: ${({ theme }) => theme.colors.bg.sidebar};
`;

const PreviewBar = styled.div`
  display: flex;
  gap: 8px;
  padding: 8px 16px 0;
  overflow-x: auto;
  flex-wrap: wrap;
`;

const PreviewItem = styled.div`
  position: relative;
  width: 60px;
  height: 60px;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  overflow: hidden;
  background: ${({ theme }) => theme.colors.bg.card};
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  animation: fadeIn 0.2s ease;
`;

const PreviewImg = styled.img`
  width: 100%;
  height: 100%;
  object-fit: cover;
`;

const FileIcon = styled.div`
  font-size: 24px;
  color: ${({ theme }) => theme.colors.primary.echoBlue};
  display: flex;
`;

const RemoveBtn = styled.button`
  position: absolute;
  top: 3px;
  right: 3px;
  width: 17px;
  height: 17px;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1px solid ${({ theme }) => theme.colors.border};
  background: ${({ theme }) => theme.colors.bg.card};
  color: ${({ theme }) => theme.colors.text.primary};
  font-size: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  cursor: pointer;
  transition: opacity 0.2s;

  &:hover {
    opacity: 0.8;
  }
`;

const InputRow = styled.div`
  display: flex;
  align-items: flex-end;
  gap: ${({ theme }) => theme.spacing.sm};
  padding: 12px ${({ theme }) => theme.spacing.lg} 14px;

  @media (max-width: 768px) {
    padding: 8px;
  }
`;

const InputWrapper = styled.div`
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: flex-end;
  gap: 2px;
  background: transparent;
  border-bottom: 1.5px solid ${({ theme }) => theme.colors.border};
  border-radius: 0;
  padding: 0 0 3px;
`;

const AttachBtn = styled.button<{ $active?: boolean }>`
  width: 32px;
  height: 32px;
  border-radius: ${({ theme }) => theme.radius.sm};
  display: flex;
  align-items: center;
  justify-content: center;
  background: ${({ $active, theme }) =>
    $active ? theme.colors.primary.echoBlue : 'transparent'};
  color: ${({ $active, theme }) =>
    $active ? theme.colors.primary.softWhite : theme.colors.secondary.warmGray};
  font-size: 17px;
  transition: all ${({ theme }) => theme.transition};
  flex-shrink: 0;

  &:hover {
    background: ${({ $active, theme }) =>
      $active ? theme.colors.primary.echoBlue : theme.colors.bg.hover};
    color: ${({ $active, theme }) => ($active ? theme.colors.primary.softWhite : theme.colors.text.primary)};
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`;

const TextInput = styled.textarea`
  flex: 1;
  min-width: 0;
  background: transparent;
  border: none;
  outline: none;
  color: ${({ theme }) => theme.colors.text.primary};
  font-family: ${({ theme }) => theme.font.nunito};
  font-size: 16px;
  resize: none;
  max-height: 120px;
  padding: 7px 6px;
  line-height: 1.45;

  &::placeholder {
    color: ${({ theme }) => theme.colors.secondary.warmGray};
    font-size: 16px;
  }

  &::-webkit-scrollbar {
    width: 4px;
  }
`;

const SendButton = styled.button<{ $hasContent: boolean }>`
  width: 34px;
  height: 34px;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  display: flex;
  align-items: center;
  justify-content: center;
  background: ${({ $hasContent, theme }) =>
    $hasContent ? theme.colors.primary.echoBlue : theme.colors.bg.card};
  color: ${({ $hasContent, theme }) =>
    $hasContent ? theme.colors.primary.softWhite : theme.colors.secondary.warmGray};
  font-size: 15px;
  box-shadow: ${({ $hasContent, theme }) => ($hasContent ? theme.shadow.sm : 'none')};
  transition: all ${({ theme }) => theme.transition};
  flex-shrink: 0;

  &:hover {
    background: ${({ $hasContent, theme }) =>
      $hasContent ? theme.colors.primary.echoBlue : theme.colors.bg.hover};
  }

  &:active {
    transform: translate(2px, 2px);
    box-shadow: none;
  }
`;

const HiddenInput = styled.input`
  position: fixed;
  top: -100px;
  left: -100px;
  opacity: 0;
  pointer-events: none;
  z-index: -1;
`;

const DeleteBar = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 4px;
  flex-shrink: 0;
`;

const DeleteBarText = styled.span`
  flex: 1;
  font-size: ${({ theme }) => theme.font.size.sm};
  color: ${({ theme }) => theme.colors.text.secondary};
`;

const DeleteBarBtn = styled.button<{ $danger?: boolean }>`
  height: 32px;
  padding: 0 14px;
  border-radius: ${({ theme }) => theme.radius.sm};
  border: 1.5px solid ${({ theme }) => theme.colors.border};
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: ${({ theme }) => theme.font.size.sm};
  font-weight: ${({ theme }) => theme.font.weight.medium};
  background: ${({ $danger, theme }) =>
    $danger ? theme.colors.danger : 'transparent'};
  color: ${({ $danger, theme }) => ($danger ? theme.colors.primary.softWhite : 'inherit')};

  &:hover {
    opacity: 0.9;
  }

  &:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
`;

export default function ChatInput({ onSend, onTypingStart, onTypingStop, disabled, deleteMode, selectedCount, onToggleDeleteMode, onDeleteSelected }: ChatInputProps) {
  const [content, setContent] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const typingTimeout = useRef<ReturnType<typeof setTimeout>>(undefined);
  const isTyping = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const recTranscriptRef = useRef('');
  const recognitionRef = useRef<any>(null);
  const recStoppedRef = useRef(false);

  const applyTranscript = () => {
    const transcript = recTranscriptRef.current.trim();
    recTranscriptRef.current = '';
    if (transcript) setContent(prev => (prev.trim() ? `${prev.trim()} ${transcript}` : transcript));
  };

  const finishTranscriptIfReady = () => {
    if (recStoppedRef.current && !recognitionRef.current) applyTranscript();
  };

  const stopRecording = () => {
    if (recTimerRef.current) clearTimeout(recTimerRef.current);
    recognitionRef.current?.stop();
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
  };

  const startRecording = async () => {
    if (recording || disabled) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      alert('Voice messages are not supported in this browser.');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      alert('Microphone access was denied.');
      return;
    }
    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
    const recorder = new MediaRecorder(stream, { mimeType: mime });
    recChunksRef.current = [];
    recTranscriptRef.current = '';
    recStoppedRef.current = false;
    recorder.ondataavailable = e => { if (e.data.size > 0) recChunksRef.current.push(e.data); };
    recorder.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      setRecording(false);
      recStoppedRef.current = true;
      const blob = new Blob(recChunksRef.current, { type: 'audio/webm' });
      if (blob.size > 0) {
        const file = new File([blob], 'voice-message.webm', { type: 'audio/webm' });
        if (file.size > MAX_FILE_SIZES['audio']) {
          alert(`Voice message too large (${formatFileSize(file.size)}, max ${formatFileSize(MAX_FILE_SIZES['audio'])})`);
        } else {
          setAttachments(prev => [...prev, { file, type: 'audio' }]);
        }
      }
      // Speech results can arrive after the recorder stops. Apply the transcript once recognition ends, or after a short fallback.
      finishTranscriptIfReady();
      setTimeout(() => {
        recognitionRef.current?.abort?.();
        recognitionRef.current = null;
        finishTranscriptIfReady();
      }, 3000);
    };
    recorderRef.current = recorder;
    recorder.start();
    setRecording(true);

    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SR) {
      const rec = new SR();
      rec.continuous = true;
      rec.interimResults = false;
      rec.onresult = (e: any) => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          if (e.results[i].isFinal) recTranscriptRef.current += `${e.results[i][0].transcript} `;
        }
      };
      rec.onend = () => {
        recognitionRef.current = null;
        finishTranscriptIfReady();
      };
      rec.onerror = () => {
        recognitionRef.current = null;
        finishTranscriptIfReady();
      };
      recognitionRef.current = rec;
      try { rec.start(); } catch { recognitionRef.current = null; }
    }

    recTimerRef.current = setTimeout(stopRecording, 60_000);
  };

  useEffect(() => () => {
    if (recTimerRef.current) clearTimeout(recTimerRef.current);
    recognitionRef.current?.stop();
    if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop();
  }, []);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`;
    }
  }, [content]);

  const handleChange = (val: string) => {
    if (val && /^\s*data:image\/[\w+.-]+;base64,/.test(val)) {
      const res = dataImageAttachment(val);
      if (res) {
        if ('att' in res) {
          setContent('');
          setAttachments(prev => [...prev, res.att]);
        } else {
          try {
            const parsed = parseDataImageUrl(val);
            if (parsed) {
              const tmp = new File([parsed.buf], 'pasted-image.jpg', { type: parsed.mime });
              setContent('');
              void addImageWithCompression(tmp);
            }
          } catch {
            setContent(val);
          }
        }
        return;
      }
    }
    setContent(val);

    if (!isTyping.current) {
      isTyping.current = true;
      onTypingStart();
    }

    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    typingTimeout.current = setTimeout(() => {
      isTyping.current = false;
      onTypingStop();
    }, 2000);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const rejected: string[] = [];
    const newAttachments: Attachment[] = [];

    for (const file of files) {
      const name = file.name.toLowerCase();
      const extMatch = name.match(/\.(\w+)$/);
      const ext = extMatch ? extMatch[1] : '';
      const isImage = file.type.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'].includes(ext);
      const isVideo = file.type.startsWith('video/') || ['mp4', 'webm', 'mov', 'avi', 'mkv'].includes(ext);
      const isAudio = file.type.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'aac', 'm4a'].includes(ext);
      const type = isImage ? 'image' as const : isVideo ? 'video' as const : isAudio ? 'audio' as const : 'file' as const;
      const maxSize = MAX_FILE_SIZES[type];
      if (maxSize && file.size > maxSize) {
        if (type === 'image') {
          void addImageWithCompression(file);
        } else {
          rejected.push(`${file.name} (${formatFileSize(file.size)}, max ${formatFileSize(maxSize)})`);
        }
        continue;
      }
      const preview = type === 'image' ? URL.createObjectURL(file) : undefined;
      newAttachments.push({ file, preview, type });
    }

    if (rejected.length > 0) {
      alert(`File too large:\n${rejected.join('\n')}`);
    }

    setAttachments(prev => [...prev, ...newAttachments]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeAttachment = (index: number) => {
    setAttachments(prev => {
      const item = prev[index];
      if (item.preview) URL.revokeObjectURL(item.preview);
      return prev.filter((_, i) => i !== index);
    });
  };

  const addImageWithCompression = async (file: File) => {
    let finalFile = file;
    if (file.size > MAX_FILE_SIZES['image']) {
      const compressed = await compressImageFile(file);
      if (!compressed) {
        alert(`Image too large (${formatFileSize(file.size)}, max ${formatFileSize(MAX_FILE_SIZES['image'])})`);
        return;
      }
      finalFile = compressed;
    }
    const preview = URL.createObjectURL(finalFile);
    setAttachments(prev => [...prev, { file: finalFile, preview, type: 'image' }]);
  };

  const handleSend = () => {
    const trimmed = content.trim();
    if ((!trimmed && attachments.length === 0) || disabled) return;
    onSend(trimmed, attachments.length > 0 ? attachments : undefined);
    setContent('');
    setAttachments([]);
    isTyping.current = false;
    onTypingStop();
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.startsWith('image/')) {
        e.preventDefault();
        const file = item.getAsFile();
        if (!file) continue;
        void addImageWithCompression(file);
        return;
      }
    }

    const text = e.clipboardData.getData('text/plain');
    if (text && text.includes('data:image/')) {
      const res = dataImageAttachment(text);
      if (res) {
        e.preventDefault();
        if ('att' in res) {
          setAttachments(prev => [...prev, res.att]);
        } else {
          try {
            const parsed = parseDataImageUrl(text);
            if (!parsed) return;
            const tmp = new File([parsed.buf], 'oversized.bin', { type: parsed.mime });
            void addImageWithCompression(tmp);
          } catch {
            alert(`Image too large (${formatFileSize(res.tooLarge)}, max ${formatFileSize(MAX_FILE_SIZES['image'])})`);
          }
        }
        return;
      }
    }
  };

  const fileIcon = (type: string) => {
    switch (type) {
      case 'image': return <FiImage />;
      case 'video': return <FiVideo />;
      case 'audio': return <FiFile />;
      default: return <FiFile />;
    }
  };

  const hasContent = !!content.trim() || attachments.length > 0;

  return (
    <Wrapper>
      {attachments.length > 0 && (
        <PreviewBar>
          {attachments.map((att, i) => (
            <PreviewItem key={i}>
              {att.type === 'image' && att.preview ? (
                <PreviewImg src={att.preview} alt={att.file.name} />
              ) : (
                <FileIcon>{fileIcon(att.type)}</FileIcon>
              )}
              <RemoveBtn onClick={() => removeAttachment(i)}>
                <FiX />
              </RemoveBtn>
            </PreviewItem>
          ))}
        </PreviewBar>
      )}
      <InputRow>
        <InputWrapper>
          {deleteMode && (
            <DeleteBar>
              <DeleteBarText>{selectedCount} message{selectedCount !== 1 ? 's' : ''} selected</DeleteBarText>
              <DeleteBarBtn onClick={onToggleDeleteMode} title="Cancel">
                <FiX size={14} />
              </DeleteBarBtn>
            </DeleteBar>
          )}
          <AttachBtn
            onClick={deleteMode ? onDeleteSelected : onToggleDeleteMode}
            title={deleteMode ? 'Delete selected messages' : 'Delete messages'}
            $active={deleteMode}
            disabled={deleteMode && !selectedCount}
          >
            <FiTrash2 />
          </AttachBtn>
          <label htmlFor="attach-file-input" style={{ display: 'flex', cursor: 'pointer' }}>
            <AttachBtn as="span" title="Attach file">
              <FiPaperclip />
            </AttachBtn>
          </label>
          {!deleteMode && (
            <AttachBtn
              type="button"
              onClick={() => (recording ? stopRecording() : void startRecording())}
              title={recording ? 'Stop and attach voice message' : 'Record voice message'}
              $active={recording}
              disabled={disabled}
            >
              {recording ? <FiSquare /> : <FiMic />}
            </AttachBtn>
          )}
          <TextInput
            ref={textareaRef}
            placeholder={deleteMode ? 'pick the messages to remove...' : recording ? 'recording, tap the square when you are done' : 'write something...'}
            value={content}
            onChange={e => handleChange(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            rows={1}
            disabled={disabled}
          />
          <SendButton
            $hasContent={hasContent}
            onClick={handleSend}
            disabled={disabled}
          >
            <FiSend />
          </SendButton>
        </InputWrapper>
        <HiddenInput
          id="attach-file-input"
          ref={fileInputRef}
          type="file"
          multiple
          accept="image/*,video/*,audio/*"
          onChange={handleFileSelect}
        />
      </InputRow>
    </Wrapper>
  );
}
