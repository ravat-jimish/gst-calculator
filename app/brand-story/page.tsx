import localFont from "next/font/local";
import { brandName, brandNameGujarati, brandTagline } from "@/lib/brand";
import { brandStoryPath } from "@/lib/legal";
import { publicMetadata } from "@/lib/seo";
import { BrandMark } from "../brand-mark";
import { LegalPage } from "../legal-page";

const gujarati = localFont({
  src: "../fonts/noto-sans-gujarati.woff2",
  weight: "400 700",
  display: "swap",
  variable: "--font-brand-gujarati",
  adjustFontFallback: false,
});

export const metadata = publicMetadata(
  brandStoryPath,
  "Brand Story",
  "Discover the Indian accounting tradition, values, and emblem behind LekhaVahi.",
);

const meanings = [
  {
    leaf: "foundation",
    title: "Foundation",
    text: "The forest-green leaf represents the trust and discipline behind well-kept records.",
  },
  {
    leaf: "growth",
    title: "Growth",
    text: "The jade leaf represents the confidence to make informed decisions and take on new opportunities.",
  },
  {
    leaf: "prosperity",
    title: "Prosperity",
    text: "The gold seed represents what a business can build through steady work and lasting relationships.",
  },
] as const;

const values = [
  ["Trust", "Handle financial information with care."],
  ["Simplicity", "Make everyday bookkeeping easy to understand."],
  ["People", "Design for the person doing the work."],
  ["Purposeful growth", "Build tools that solve a real business problem."],
  ["Clarity", "Show where the numbers come from."],
  ["Progress", "Improve the tools while respecting the habits that work."],
];

export default function BrandStoryPage() {
  return (
    <LegalPage title="Brand Story" currentPath={brandStoryPath}>
      <div className={`brand-story ${gujarati.variable}`}>
        <section
          className="brand-story-hero"
          aria-labelledby="brand-story-name"
        >
          <BrandMark />
          <div>
            <h2 id="brand-story-name">{brandName}</h2>
            <p lang="gu">{brandNameGujarati}</p>
            <p className="brand-story-tagline">{brandTagline}</p>
          </div>
        </section>

        <section
          className="brand-story-section"
          aria-labelledby="story-heritage"
        >
          <h2 id="story-heritage">The account book behind the name</h2>
          <p>
            For generations, Indian business owners used a <em>vahi</em> to
            record what they bought, sold, and owed. A well-kept book helped
            them honour commitments and keep track of the people they did
            business with.
          </p>
          <dl className="brand-story-grid brand-story-words">
            <div>
              <dt>
                Lekha <span lang="gu">લેખા</span>
              </dt>
              <dd>The record of a transaction.</dd>
            </div>
            <div>
              <dt>
                Vahi <span lang="gu">વહી</span>
              </dt>
              <dd>The account book that holds those records.</dd>
            </div>
          </dl>
        </section>

        <section className="brand-story-section" aria-labelledby="story-emblem">
          <h2 id="story-emblem">What the emblem means</h2>
          <p>
            The two leaves open like the pages of an account book, with a seed
            rising from the centre.
          </p>
          <dl className="brand-story-leaves">
            {meanings.map(({ leaf, title, text }) => (
              <div key={leaf}>
                <dt>
                  <span className="brand-story-leaf">
                    <BrandMark leaf={leaf} />
                  </span>
                  {title}
                </dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="brand-story-section" aria-labelledby="story-values">
          <h2 id="story-values">What guides our work</h2>
          <dl className="brand-story-grid brand-story-values">
            {values.map(([title, text]) => (
              <div key={title}>
                <dt>{title}</dt>
                <dd>{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section
          className="brand-story-section brand-story-founder"
          aria-labelledby="story-founder"
        >
          <h2 id="story-founder">A note from the founder</h2>
          <div className="brand-story-letter">
            <p>
              I believe independent traders and small business owners deserve
              tools that help them understand, manage, and grow their businesses
              with the same confidence as larger companies.
            </p>
            <p>
              That belief is why I’m building {brandName}. I want it to feel as
              familiar as opening your account book. You can see what customers
              owe, what you have in stock, and how your invoices, payments, and
              GST records fit together.
            </p>
            <p>
              My goal is to make the numbers easier to understand so you have
              more time for the work and the people behind them.
            </p>
            <footer className="brand-story-attribution">
              <strong>Jimish Ravat</strong>
              <span>Founder, {brandName}</span>
            </footer>
          </div>
        </section>

        <section
          className="brand-story-closing"
          aria-labelledby="story-closing"
        >
          <h2 id="story-closing">The next chapter is yours</h2>
          <BrandMark />
          <p className="brand-story-closing-message">
            <span>Great businesses aren’t built in a day.</span>
            <span>They’re built one entry at a time.</span>
          </p>
          <p className="brand-story-closing-wish">
            Let every entry count.
            <br />
            Let every effort matter.
            <br />
            Let every business flourish.
          </p>
          <div className="brand-story-closing-signoff">
            <strong>{brandName}.</strong>
            <p>{brandTagline}</p>
          </div>
        </section>
      </div>
    </LegalPage>
  );
}
