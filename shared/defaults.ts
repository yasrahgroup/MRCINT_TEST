import type { QuickConnectSettings } from './types.ts';

export const DEFAULT_LOGO_URL = '/assets/aistudio/Logo_cd10f2ea.png';

export const DEFAULT_QUICK_CONNECT: QuickConnectSettings = {
  enabled: true,
  title: 'Quick Connect',
  statusText: 'Chris is Online',
  greeting: 'Need pricing or a quick technical answer? Send a note below to speak directly with our team.',
  whatsappNumber: '971547795472',
  whatsappDisplay: '+971 54 779 5472',
  email: 'info@mrcint.com',
  mobile: '+971 50 550 8798',
  mobileHref: 'tel:+971505508798',
  defaultMessage: 'Hello, I would like to connect with MRC International FZE.',
  topics: [
    {
      id: 'topic-quote',
      label: 'Request a Quote',
      text: 'Hello, I would like to request a product quotation from MRC International.',
    },
    {
      id: 'topic-tech',
      label: 'Technical Support',
      text: 'Hello, I would like technical assistance from the MRC International team.',
    },
    {
      id: 'topic-general',
      label: 'General Enquiry',
      text: 'Hello, I have a general enquiry about your products and services.',
    },
  ],
};

export const DEFAULT_FOOTER_CREDIT = 'Digital Experience by Azaroth Tech-Hive';

export const DEFAULT_PARTNERS_COPY = {
  eyebrow: 'Leading Supply Partners',
  headline: 'Trusted by 200+ world-class industrial brands and organizations of all sizes.',
  description:
    'We proudly supply products from leading names in semiconductors, personal safety equipment, and industrial motors — ensuring dependable quality across every order.',
};

export const DEFAULT_WHY_CHOOSE_COPY = {
  eyebrow: 'Why Choose Us',
  headline: 'Real People. Real Work. Real Rewards.',
  description:
    'Empowering real individuals through hard work and dedication, leading to meaningful and tangible rewards.',
};

export function resolveQuickConnect(input?: Partial<QuickConnectSettings> | null): QuickConnectSettings {
  if (!input || typeof input !== 'object') {
    return DEFAULT_QUICK_CONNECT;
  }
  const topics = Array.isArray(input.topics)
    ? input.topics.filter(
        (t) =>
          t &&
          typeof t.label === 'string' &&
          t.label.trim().length > 0 &&
          typeof t.text === 'string' &&
          t.text.trim().length > 0
      )
    : DEFAULT_QUICK_CONNECT.topics;

  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_QUICK_CONNECT.enabled,
    title: typeof input.title === 'string' && input.title.trim() ? input.title.trim() : DEFAULT_QUICK_CONNECT.title,
    statusText:
      typeof input.statusText === 'string' && input.statusText.trim()
        ? input.statusText.trim()
        : DEFAULT_QUICK_CONNECT.statusText,
    greeting:
      typeof input.greeting === 'string' && input.greeting.trim()
        ? input.greeting.trim()
        : DEFAULT_QUICK_CONNECT.greeting,
    whatsappNumber:
      typeof input.whatsappNumber === 'string'
        ? input.whatsappNumber.replace(/[^\d]/g, '')
        : DEFAULT_QUICK_CONNECT.whatsappNumber,
    whatsappDisplay:
      typeof input.whatsappDisplay === 'string'
        ? input.whatsappDisplay.trim()
        : DEFAULT_QUICK_CONNECT.whatsappDisplay,
    email: typeof input.email === 'string' ? input.email.trim() : DEFAULT_QUICK_CONNECT.email,
    mobile: typeof input.mobile === 'string' ? input.mobile.trim() : DEFAULT_QUICK_CONNECT.mobile,
    mobileHref:
      typeof input.mobileHref === 'string' && input.mobileHref.trim()
        ? input.mobileHref.trim()
        : DEFAULT_QUICK_CONNECT.mobileHref,
    defaultMessage:
      typeof input.defaultMessage === 'string' && input.defaultMessage.trim()
        ? input.defaultMessage.trim()
        : DEFAULT_QUICK_CONNECT.defaultMessage,
    topics: topics.length > 0 ? topics : [],
  };
}
