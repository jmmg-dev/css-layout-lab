'use client';

import { useState } from 'react';
import { CheckIcon, CopyIcon } from '../icons';

type Props = {
  text: string;
  label: string;
  copiedLabel: string;
  /** Name of what is copied, for screen readers when only the icon shows. */
  name?: string;
  className?: string;
};

/** Copies a text to the clipboard and says so for two seconds. */
export function CopyButton({ text, label, copiedLabel, name, className }: Props) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <button
      type="button"
      className={className}
      onClick={copy}
      aria-label={name ? `${copied ? copiedLabel : label}: ${name}` : undefined}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      {!name && (copied ? copiedLabel : label)}
    </button>
  );
}
