import React, { useState } from 'react';
import Button from '@/components/ui/Button';
import apiClient from '@/services/apiClient';

const ForgotPasswordPage: React.FC = () => {
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      await apiClient.post('/auth/resend-otp', { phone });
      setSent(true);
    } catch (err: any) {
      setError(err.message || 'Failed to send OTP. Check the phone number and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="flex justify-center">
          <span className="text-6xl">🚑</span>
        </div>
        <h2 className="mt-6 text-center text-3xl font-extrabold text-gray-900">
          Account Recovery
        </h2>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-white py-8 px-4 shadow sm:rounded-lg sm:px-10">
          {error && (
            <div className="mb-4 bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded">
              {error}
            </div>
          )}

          {sent ? (
            <div className="text-center space-y-4">
              <div className="text-5xl">📱</div>
              <h3 className="text-lg font-semibold text-gray-900">OTP Sent</h3>
              <p className="text-gray-600 text-sm">
                If <strong>{phone}</strong> is registered, an OTP has been sent to that number.
              </p>
              <p className="text-gray-500 text-sm">
                To reset your password, please contact your system administrator with your phone number and the OTP you received.
              </p>
              <a
                href="/login"
                className="block mt-4 text-sm font-medium text-red-600 hover:text-red-700"
              >
                Back to Login
              </a>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-6">
              <div>
                <label htmlFor="phone" className="block text-sm font-medium text-gray-700">
                  Registered Phone Number
                </label>
                <input
                  id="phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+256771234567"
                  className="mt-1 appearance-none block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm placeholder-gray-400 focus:outline-none focus:ring-red-500 focus:border-red-500"
                />
              </div>
              <Button type="submit" variant="primary" size="lg" loading={loading} className="w-full">
                Send Verification OTP
              </Button>
              <div className="text-center">
                <a href="/login" className="text-sm text-red-600 hover:text-red-700">
                  Back to Login
                </a>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

export default ForgotPasswordPage;
