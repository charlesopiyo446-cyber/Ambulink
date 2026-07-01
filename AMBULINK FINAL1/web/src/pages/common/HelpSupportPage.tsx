/**
 * AMBULINK Help & Support Page (Web)
 * Matches mobile HelpSupportScreen: FAQs, contact info, emergency notice
 */

import React, { useState } from 'react';

const FAQS = [
  {
    question: 'How do I request an emergency ambulance?',
    answer:
      'On your home page, click the red SOS button. The system will use your browser location to dispatch the nearest available ambulance automatically. You can also select the emergency type and number of ambulances needed.',
  },
  {
    question: 'How do I book a non-emergency ambulance?',
    answer:
      'Click "Book Ambulance" from the sidebar. Fill in your destination, preferred pickup time, service provider, and payment method, then confirm your booking.',
  },
  {
    question: 'What if my location is not detected?',
    answer:
      'Ensure Location access is allowed in your browser settings. You will see a prompt to allow location — click "Allow". If on a desktop, location accuracy may be lower than on a mobile device.',
  },
  {
    question: 'How do I track my ambulance after requesting?',
    answer:
      'After submitting a request you will see a "Track Live" button next to active requests on the My Requests page. Click it to open the live tracking map showing the ambulance moving toward you in real time.',
  },
  {
    question: 'How do I cancel a request?',
    answer:
      'Go to My Requests, open the active request, and click Cancel. Cancellations more than 1 hour before the pickup time are free. Late cancellations (within 1 hour) are flagged in the system.',
  },
  {
    question: 'How do I update my profile or change my password?',
    answer:
      'Go to the Profile page using the user icon in the top-right corner. Click "Edit Profile" to update your details, or "Change Password" to set a new password.',
  },
  {
    question: 'Which payment methods are accepted?',
    answer:
      'Cash on arrival and Mobile Money (MTN MoMo / Airtel Money) are both supported. Select your preferred method during booking.',
  },
];

const HelpSupportPage: React.FC = () => {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const toggle = (i: number) => setExpandedIndex(prev => (prev === i ? null : i));

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Banner */}
      <div className="bg-red-600 rounded-xl p-8 text-center text-white">
        <div className="text-5xl mb-3">🛟</div>
        <h1 className="text-2xl font-bold">Help &amp; Support</h1>
        <p className="text-red-100 mt-1 text-sm">We're here 24 / 7 for emergencies</p>
      </div>

      {/* Emergency notice */}
      <div className="bg-red-50 border-l-4 border-red-500 rounded-lg p-4 flex gap-3 items-start">
        <span className="text-red-500 text-xl mt-0.5">⚠️</span>
        <p className="text-sm text-gray-700">
          For life-threatening emergencies dial{' '}
          <strong className="text-red-600">911</strong> or use the SOS button in the app immediately.
        </p>
      </div>

      {/* Contact cards */}
      <div>
        <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider mb-3">Contact Us</h2>
        <div className="space-y-3">
          <a
            href="tel:+256800100911"
            className="flex items-center gap-4 bg-white rounded-lg shadow p-4 hover:shadow-md transition-shadow"
          >
            <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center text-green-600 text-xl flex-shrink-0">
              📞
            </div>
            <div className="flex-1">
              <p className="text-xs font-medium text-gray-500">Support Hotline</p>
              <p className="text-base font-bold text-gray-900">+256 800 100 911</p>
              <p className="text-xs text-gray-400">Available 24 / 7</p>
            </div>
            <span className="text-gray-400">›</span>
          </a>

          <a
            href="mailto:support@ambulink.ug"
            className="flex items-center gap-4 bg-white rounded-lg shadow p-4 hover:shadow-md transition-shadow"
          >
            <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 text-xl flex-shrink-0">
              ✉️
            </div>
            <div className="flex-1">
              <p className="text-xs font-medium text-gray-500">Email Support</p>
              <p className="text-base font-bold text-gray-900">support@ambulink.ug</p>
              <p className="text-xs text-gray-400">Response within 24 hours</p>
            </div>
            <span className="text-gray-400">›</span>
          </a>
        </div>
      </div>

      {/* FAQs */}
      <div>
        <h2 className="text-sm font-bold text-gray-500 uppercase tracking-wider mb-3">
          Frequently Asked Questions
        </h2>
        <div className="space-y-2">
          {FAQS.map((faq, i) => (
            <div key={i} className="bg-white rounded-lg shadow overflow-hidden">
              <button
                type="button"
                onClick={() => toggle(i)}
                className="w-full flex items-start justify-between gap-3 p-4 text-left hover:bg-gray-50 transition-colors"
              >
                <span className="text-sm font-medium text-gray-900 flex-1">{faq.question}</span>
                <span className="text-gray-400 text-lg leading-none flex-shrink-0 mt-0.5">
                  {expandedIndex === i ? '▲' : '▼'}
                </span>
              </button>
              {expandedIndex === i && (
                <div className="px-4 pb-4">
                  <p className="text-sm text-gray-600 leading-relaxed">{faq.answer}</p>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* App version */}
      <p className="text-center text-xs text-gray-400 pb-4">
        AMBULINK v2.1.0 — Made in Uganda 🇺🇬
      </p>
    </div>
  );
};

export default HelpSupportPage;
