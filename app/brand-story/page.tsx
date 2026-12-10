import type { Metadata } from "next";
import { BrandMark } from "../brand-mark";
import { LegalPage } from "../legal-page";
import { brandStoryPath } from "../../lib/legal";

export const metadata: Metadata = {
  title: "Brand Story | ArthDesk",
};

const meanings = [
  { leaf: "foundation", title: "Foundation", text: "The Forest leaf represents the records and habits that give a business stability. Invoices, payments, and a clear ledger help owners understand where they stand." },
  { leaf: "growth", title: "Growth", text: "The Jade leaf looks ahead. Inventory and reports help owners spot opportunities, make better decisions, and build on what is working." },
  { leaf: "prosperity", title: "Prosperity", text: "The Gold centre represents Artha and the value a business can build over time. In ArthDesk, Gold highlights the information that deserves a closer look." },
] as const;

export default function BrandStoryPage() {
  return <LegalPage title="Brand Story" currentPath={brandStoryPath}>
    <section className="brand-story-hero" aria-labelledby="brand-story-name">
      <BrandMark />
      <h2 id="brand-story-name">ArthDesk</h2>
      <p>Rooted in trust. Built for growth.</p>
    </section>
    <section>
      <h2>Why ArthDesk exists</h2>
      <p>Every business begins with a belief. A belief that something small can become something meaningful, that hard work can become prosperity, and that today’s efforts can build a better tomorrow.</p>
      <p>ArthDesk brings invoices, payments, GST records, and stock into one workspace. The name pairs the idea of Artha, or prosperity, with a desk for the work that helps a business get there.</p>
    </section>
    <section>
      <h2>What the logo means</h2>
      <dl className="brand-story-leaves">
        {meanings.map(({ leaf, title, text }) => <div key={leaf}>
          <span className="brand-story-leaf"><BrandMark leaf={leaf} /></span>
          <dt>{title}</dt>
          <dd>{text}</dd>
        </div>)}
      </dl>
    </section>
    <section>
      <h2>How the design supports the work</h2>
      <p>Warm neutrals give records and numbers room to breathe. Forest anchors navigation, Jade marks primary actions, and Gold draws attention to selected states and key figures.</p>
      <p className="brand-story-tagline">Clarity for today. Confidence for tomorrow.</p>
    </section>
  </LegalPage>;
}
