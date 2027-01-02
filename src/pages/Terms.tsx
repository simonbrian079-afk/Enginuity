import { useEffect } from 'react';
import { TERMS_VERSION } from '../lib/terms';

type Block = string | string[];
const SECTIONS: [string, Block[]][] = [
  ["1. Who we are and what these terms cover", [
    "Enginuity is operated by Simon Brian Kutoto Wanyama, P.O. Box 271-30105, Soy, Kenya (\"we\", \"us\"). Contact: simonbrian079@gmail.com.",
    "These terms cover every product, website, app, tool and service we offer now or later under the Enginuity name (\"the Services\"). A new product may have extra terms. We will show them before you first use it, and they apply to that product only.",
    "By ticking \"I agree\" when you sign up or pay, you accept these terms. If you don't agree, don't use the Services."]],
  ["2. Who may use the Services", [
    "You must be 18 or older, or have the consent of a parent or guardian who accepts these terms for you. Give accurate account details, keep your login private and tell us if someone else uses your account. You may close your account at any time by emailing us. Closing it doesn't by itself entitle you to a refund, and doesn't remove any refund right you have."]],
  ["3. Learning tool, not professional advice", [
    "The Services help you study. Answers, calculations, simulations and AI output can be wrong or incomplete. Check them before relying on them.",
    "Don't use the Services as the sole basis for designing, building, certifying or operating real equipment or installations, or for any decision affecting safety. Use a qualified professional.",
    "You are responsible for following your institution's rules on assessed work. We don't guarantee any grade or result."]],
  ["4. Acceptable use", [
    "You must not:",
    ["cheat in exams or submit work where your institution forbids it", "bypass limits, share accounts or resell access", "scrape, copy or reverse engineer the Services, except where the law allows it", "upload anything unlawful, harmful or that you have no right to share", "attack, overload or probe the Services without our written permission"],
    "We may limit or suspend an account that breaks these terms. Where practical we will tell you why and let you respond. If we end a paid plan without a serious breach by you, we will refund the unused part."]],
  ["5. Content and ownership", [
    "We and our licensors own the Services, including the software, design and name. Don't use our name or logo in a way that suggests we endorse you. If you send us ideas or feedback, we may use them without owing you payment. You keep ownership of what you upload. You allow us to store and process it only to provide, secure and improve the Services. You may use answers for your own study. Others may receive similar answers, and AI output may not be exclusively yours or protected by copyright. If you believe something on the Services infringes your rights, email us with details. We will review it and remove it where appropriate."]],
  ["6. Plans and payments", [
    "Exact solutions produced by the program itself are free and unlimited under current plans. AI help and some other features have allowances shown on the Plans page. Unused allowance doesn't carry over.",
    "Prices are in Kenya shillings and shown before you pay. Paystack processes payments. Plans are one-time purchases and don't renew automatically. Buying again while a plan is active adds time.",
    "We may change prices, features or limits. Changes won't reduce a plan you have already paid for, unless the law or security requires it, in which case we will offer a fair refund."]],
  ["7. Refunds", [
    "You may request a refund within 3 days of paying, using Request refund on the Plans page or by emailing us. It is eligible if:",
    ["the payment is yours and was successful", "you have used 20 AI units or fewer since paying", "you have not received another refund in the past 12 months"],
    "A repeat request is reviewed by a person. Approved refunds go back through Paystack and the paid plan ends. These limits don't affect any refund or cancellation right you have by law, including for a duplicate charge or a service we failed to provide."]],
  ["8. Availability and changes to the Services", [
    "We work to keep the Services running but don't promise they will always be available or error free. We may change or retire features. If we retire something you paid for, we will refund the unused part. We aren't responsible for delays caused by events outside our reasonable control. The Services rely on other companies, such as payment, hosting and AI providers, and may link to other sites. Their own terms apply when you deal with them directly."]],
  ["9. Our liability", [
    "To the fullest extent the law allows:",
    ["we are not liable for indirect or unforeseeable losses, including lost grades, opportunities, profits or data", "our total liability for any claim is limited to the greater of what you paid us in the previous 12 months or KSh 1,000"],
    "Nothing in these terms limits liability for fraud, death or personal injury caused by negligence, or any liability, warranty or consumer right that cannot legally be limited or excluded.",
    "If someone brings a claim against us because you broke these terms or the law, you will cover our reasonable resulting costs, as far as the law allows."]],
  ["10. Complaints and disputes", [
    "Email us first with what happened and what you want. We will try to resolve it within 30 days. Either side may suggest mediation. This doesn't stop you from going to court or to a regulator at any time.",
    "Kenyan law applies, and the courts of Kenya have jurisdiction."]],
  ["11. Privacy notice", [
    "What we collect: account details, questions, uploads, history, usage records, payment references and basic technical and analytics data. We don't receive your full card number or mobile money PIN.",
    "Why: to run your account, answer questions, take payments, enforce limits, prevent abuse, fix problems and meet legal duties.",
    "Who receives it: service providers including Supabase (database and sign-in), Vercel (hosting and analytics), Paystack (payments) and AI providers such as Google, Anthropic, OpenAI or OpenRouter. Some process data outside Kenya. We may also disclose data where a law, a court or a lawful authority requires it. Don't include sensitive personal information in questions or uploads.",
    "How long: while your account is open and as long as needed afterwards for legal, accounting, security or dispute reasons.",
    "Your rights: you may ask to see, correct, delete or receive a copy of your data, or object to its use. Email us. You may also complain to the Office of the Data Protection Commissioner.",
    "Marketing: promotions and motivational messages are sent only if you opt in. Every one has a free, simple way to stop. We don't send marketing to anyone we know is under 18. Account, payment and security messages are still sent."]],
  ["12. General", [
    "We may update these terms. We will show the new date and give reasonable notice of important changes. Changes don't apply to disputes that arose earlier. If one part of these terms is invalid, the rest still applies. Not enforcing a right straight away doesn't waive it. We may transfer these terms to a company that takes over the Services, without reducing your rights. We may send you notices by email or within the Services. These terms, with any extra terms we show you, are the whole agreement between us about the Services. Parts that should naturally continue, such as ownership and liability, still apply after your account closes."]],
];

export default function Terms() {
  useEffect(() => {
    if (window.location.hash === '#privacy') document.getElementById('privacy')?.scrollIntoView();
  }, []);
  return (
    <main className="tm">
      <style>{`
        body { background: #09090b; }
        .tm { max-width: 720px; margin: 0 auto; padding: 48px 22px 96px; color: #c9c8c3; font: 15px/1.7 'Geist', 'Inter', system-ui, sans-serif; }
        .tm a { color: #dbb566; }
        .tm h1 { margin: 24px 0 4px; color: #f4f3ef; font-size: 28px; line-height: 1.25; letter-spacing: -.02em; }
        .tm h2 { margin: 34px 0 8px; color: #f4f3ef; font-size: 17px; }
        .tm strong { color: #f4f3ef; font-weight: 600; }
        .tm small { color: #8d8d90; font-size: 13px; }
      `}</style>
      <a href="/">Back to Enginuity</a>
      <h1>Terms of Service and Privacy Notice</h1>
      <small>Version {TERMS_VERSION}</small>
      {SECTIONS.map(([title, blocks]) => (
        <section key={title} id={title.startsWith('11.') ? 'privacy' : undefined}>
          <h2>{title}</h2>
          {blocks.map((b, i) => {
            if (Array.isArray(b)) return <ul key={i}>{b.map((x) => <li key={x}>{x}</li>)}</ul>;
            const cut = title.startsWith('11.') ? b.indexOf(':') + 1 : 0;
            return <p key={i}>{cut > 0 && <strong>{b.slice(0, cut)}</strong>}{b.slice(cut)}</p>;
          })}
        </section>
      ))}
    </main>
  );
}