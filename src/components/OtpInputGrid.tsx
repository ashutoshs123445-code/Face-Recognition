import React, { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

interface OtpInputGridProps {
  value: string;
  onChange: (next: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  hasError?: boolean;
  isSuccess?: boolean;
}

export const OtpInputGrid: React.FC<OtpInputGridProps> = ({
  value,
  onChange,
  onComplete,
  disabled = false,
  hasError = false,
  isSuccess = false,
}) => {
  const prefersReduced = useReducedMotion();
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] || '');

  useEffect(() => {
    if (!disabled && !isSuccess) {
      const firstEmpty = digits.findIndex((d) => !d);
      const targetIdx = firstEmpty === -1 ? 5 : firstEmpty;
      inputRefs.current[targetIdx]?.focus();
    }
    // Focus only on mount or reset to empty
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled, isSuccess]);

  const emitCode = (nextDigits: string[]) => {
    const joined = nextDigits.join('').slice(0, 6);
    onChange(joined);
    if (joined.length === 6 && /^\d{6}$/.test(joined) && onComplete) {
      onComplete(joined);
    }
  };

  const handleDigitChange = (index: number, raw: string) => {
    if (disabled || isSuccess) return;
    const onlyNums = raw.replace(/\D/g, '');
    if (!onlyNums) {
      const next = [...digits];
      next[index] = '';
      emitCode(next);
      return;
    }

    // Handle multi-char OS autofill or fast paste into one box
    if (onlyNums.length > 1) {
      const next = [...digits];
      for (let offset = 0; offset < onlyNums.length && index + offset < 6; offset++) {
        next[index + offset] = onlyNums[offset];
      }
      emitCode(next);
      const focusIdx = Math.min(5, index + onlyNums.length);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = onlyNums[0];
    emitCode(next);
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled || isSuccess) return;

    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        emitCode(next);
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = '';
        emitCode(next);
        inputRefs.current[index - 1]?.focus();
      }
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    if (disabled || isSuccess) return;
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    const next = Array.from({ length: 6 }, (_, i) => pasted[i] || '');
    emitCode(next);
    const focusIdx = Math.min(5, Math.max(0, pasted.length - 1));
    inputRefs.current[focusIdx]?.focus();
  };

  return (
    <motion.div
      className="grid grid-cols-6 gap-2 sm:gap-2.5"
      animate={
        prefersReduced
          ? undefined
          : hasError
            ? { x: [-6, 6, -5, 5, -2, 2, 0] }
            : { x: 0 }
      }
      transition={{ duration: 0.35 }}
      role="group"
      aria-label="6-digit verification code"
    >
      {digits.map((digit, index) => {
        const filled = Boolean(digit);
        return (
          <motion.div
            key={index}
            animate={
              prefersReduced
                ? undefined
                : isSuccess
                  ? { scale: [1, 1.09, 1], y: [0, -4, 0] }
                  : filled
                    ? { scale: [1, 1.05, 1] }
                    : { scale: 1 }
            }
            transition={{
              duration: isSuccess ? 0.35 : 0.2,
              delay: isSuccess ? index * 0.045 : 0,
            }}
          >
            <input
              ref={(el) => {
                inputRefs.current[index] = el;
              }}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              autoComplete={index === 0 ? 'one-time-code' : 'off'}
              value={digit}
              disabled={disabled || isSuccess}
              onChange={(e) => handleDigitChange(index, e.target.value)}
              onKeyDown={(e) => handleKeyDown(index, e)}
              onPaste={handlePaste}
              onFocus={(e) => e.currentTarget.select()}
              aria-label={`Verification digit ${index + 1} of 6`}
              className={`liquid-glass-input h-12 w-full rounded-xl text-center font-mono text-lg font-bold tracking-tight tabular-nums outline-none sm:h-14 sm:text-xl ${
                isSuccess
                  ? '!border-emerald-500/80 !bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : hasError
                    ? '!border-rose-500/80 !bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    : filled
                      ? 'border-blue-500/70 text-slate-900 dark:border-cyan-400/70 dark:text-white'
                      : 'text-slate-900 dark:text-slate-100'
              }`}
            />
          </motion.div>
        );
      })}
    </motion.div>
  );
};
