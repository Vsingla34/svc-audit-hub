// Terms & Conditions text shown in the "details" pop-up.
// Edit the wording here; nothing else needs to change.
// Bump TERMS_VERSION whenever the meaning changes, so you know who accepted which version.

export const TERMS_VERSION = '2026-12-14';
export const TERMS_UPDATED = '14 December 2026';

export type TermsSection = { title: string; body: string };

export const TERMS_SECTIONS: TermsSection[] = [
    {
        title: 'Who can join',
        body: 'You must be 18 or older and a professional who can legally work in India. You may hold one account only, and you must keep your login private.',
    },
    {
        title: 'Your profile and verification',
        body: 'Everything you enter (qualifications, experience, address, documents) must be true and belong to you. StockCheck360 may check your details, and may approve, reject or ask you to correct them. Changes to key details such as qualifications, resume, competencies and address need approval again.',
    },
    {
        title: 'How the platform works',
        body: 'Audit Flow connects auditors with employers who post assignments. Applying does not guarantee work; an assignment is yours only when it is allotted to you. You work as an independent professional and are not an employee of StockCheck360 unless you sign a separate written agreement.',
    },
    {
        title: 'On-site conduct and attendance',
        body: 'Follow the client\'s site rules and safety instructions. Check in and out only when you are actually at the site: your phone\'s location is used to confirm attendance. Reports and figures you submit must be accurate, complete and on time. False reports or false attendance can lead to removal.',
    },
    {
        title: 'Confidentiality',
        body: 'Stock figures, financial records, documents and any other information you see on an assignment belong to the client and are confidential. Do not copy, share, photograph or use them for anything other than the assignment. This duty continues after the assignment ends.',
    },
    {
        title: 'Payments and taxes',
        body: 'Fees are as stated on each assignment. Payment is made to your verified bank account after your work and invoice are approved. Tax such as TDS is deducted where the law requires it, and you are responsible for your own income tax and GST. Wrong bank details can delay payment.',
    },
    {
        title: 'Notifications and messages',
        body: 'You agree to receive app notifications, emails and, where you have given your number, calls or messages about assignments, approvals and payments. You can switch off non-essential alerts in your device settings.',
    },
    {
        title: 'Your data',
        body: 'We collect your profile, documents, bank and KYC details, and your location while you check in or out. We use them to run the platform, verify you, pay you and meet legal duties. We share them only with the employers on your assignments, with service providers who help us run the platform, and with authorities when the law requires. We do not sell your data. You can ask us to correct your data, or to delete it, subject to what the law requires us to keep.',
    },
    {
        title: 'Suspension and closing your account',
        body: 'We may suspend or remove an account for false information, misconduct, breach of confidentiality or repeated no-shows. You may close your account at any time once your open assignments and payments are settled.',
    },
    {
        title: 'Liability, disputes and changes',
        body: 'The platform is provided as it is, and to the extent the law allows we are not liable for indirect or consequential loss. These terms are governed by the laws of India, and disputes fall under the courts at the place of StockCheck360\'s registered office. If we change these terms we will tell you in the app, and continuing to use Audit Flow means you accept the change.',
    },
];

export const KYC_SECTIONS: TermsSection[] = [
    {
        title: 'What we collect',
        body: 'Your bank account number and IFSC code, PAN, Aadhaar number, copies of your Aadhaar, PAN and cancelled cheque, and optionally a UPI QR code.',
    },
    {
        title: 'Why we need it',
        body: 'To confirm who you are, to pay you, to deduct and report tax (for example TDS), to prevent fraud, and to meet legal and audit requirements.',
    },
    {
        title: 'About Aadhaar',
        body: 'We ask for your Aadhaar only to confirm your identity. You may upload a copy with the first eight digits masked, as long as the rest of the document is clearly readable.',
    },
    {
        title: 'Who can see it',
        body: 'Only the authorised StockCheck360 admin team who verify and pay you. Employers cannot see your bank or KYC details. We share them with banks, payment partners or authorities only when needed to pay you or when the law requires.',
    },
    {
        title: 'How it is stored',
        body: 'Documents are kept in private storage and opened only through short-lived secure links. We keep your details while your account is active and for as long as the law requires afterwards.',
    },
    {
        title: 'Your choices',
        body: 'You can correct your details at any time (changes are re-verified before payouts use them). You can ask us to delete your data, subject to legal retention. If you withdraw this consent we will not be able to pay you.',
    },
    {
        title: 'Your declaration',
        body: 'These documents and details are mine, they are genuine, and the bank account is in my own name.',
    },
];