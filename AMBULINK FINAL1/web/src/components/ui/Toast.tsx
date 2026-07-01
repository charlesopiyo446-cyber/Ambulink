/**
 * AMBULINK Toast Notification Component
 */

import React, { useEffect, useState } from 'react';

interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  message: string;
  duration?: number;
}

let toastQueue: ToastMessage[] = [];
let listeners: Array<(messages: ToastMessage[]) => void> = [];

// eslint-disable-next-line react-refresh/only-export-components
export const showToast = (
  message: string,
  type: ToastMessage['type'] = 'info',
  duration: number = 5000
) => {
  const id = Math.random().toString(36).substring(7);
  const toast: ToastMessage = { id, type, message, duration };
  
  toastQueue = [...toastQueue, toast];
  listeners.forEach(listener => listener(toastQueue));

  if (duration > 0) {
    setTimeout(() => {
      removeToast(id);
    }, duration);
  }
};

const removeToast = (id: string) => {
  toastQueue = toastQueue.filter(t => t.id !== id);
  listeners.forEach(listener => listener(toastQueue));
};

const Toast: React.FC = () => {
  const [messages, setMessages] = useState<ToastMessage[]>([]);

  useEffect(() => {
    listeners.push(setMessages);
    return () => {
      listeners = listeners.filter(l => l !== setMessages);
    };
  }, []);

  if (messages.length === 0) return null;

  const typeStyles = {
    success: 'bg-green-50 border-green-200 text-green-800',
    error: 'bg-red-50 border-red-200 text-red-800',
    warning: 'bg-yellow-50 border-yellow-200 text-yellow-800',
    info: 'bg-blue-50 border-blue-200 text-blue-800',
  };

  return (
    <div className="fixed top-4 right-4 z-50 space-y-2">
      {messages.map(toast => (
        <div
          key={toast.id}
          className={`min-w-[300px] max-w-md px-4 py-3 rounded-lg border shadow-lg flex items-start justify-between ${typeStyles[toast.type]}`}
        >
          <p className="text-sm font-medium flex-1">{toast.message}</p>
          <button
            onClick={() => removeToast(toast.id)}
            className="ml-3 text-gray-400 hover:text-gray-600"
          >
            <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20">
              <path
                fillRule="evenodd"
                d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                clipRule="evenodd"
              />
            </svg>
          </button>
        </div>
      ))}
    </div>
  );
};

export default Toast;
