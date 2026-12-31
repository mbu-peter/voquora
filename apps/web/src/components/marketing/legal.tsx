import Link from "next/link";

const contact = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

export default function Legal({ title, sections }: { title: string; sections: [string, string][] }) {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12 leading-7 text-[#17181c]">
      <Link href="/" className="text-sm underline">Voquora</Link>
      <h1 className="mt-6 text-3xl font-bold">{title}</h1>
      <p className="mt-2 text-sm text-gray-500">Last updated 31 December 2026</p>
      {sections.map(([heading, text]) => (
        <section key={heading} className="mt-8">
          <h2 className="text-lg font-semibold">{heading}</h2>
          <p className="mt-2">{text}</p>
        </section>
      ))}
      {contact && (
        <p className="mt-8">Contact: <a className="underline" href={`mailto:${contact}`}>{contact}</a></p>
      )}
    </main>
  );
}
