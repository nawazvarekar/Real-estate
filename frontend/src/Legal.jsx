// Terms and privacy text shown from the login page. A plain-language draft: have a lawyer review it before real use.
import { useEffect, useRef } from 'react'

const DOCS = {
  terms: {
    title: 'Terms and Conditions',
    sections: [
      ['Who may use this system', 'Only people approved by an administrator may sign in. Your account is personal. Keep your password to yourself.'],
      ['Acceptable use', 'Use client details only for the company’s sales work. Do not copy, share or export them for any other purpose.'],
      ['Contacting clients', 'Add only numbers you are allowed to contact. Respect do-not-call requests and permitted calling hours.'],
      ['Prices and availability', 'Figures shown here, including cost sheets and brochures, are indicative until confirmed in writing and checked against RERA records.'],
      ['Access', 'An administrator may disable an account at any time. Actions taken in the system may be recorded.'],
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    sections: [
      ['What is stored', 'Your name, username and email. Client names, phone numbers, emails, notes, call transcripts, emails, bookings, payments and a document checklist. For each sign-in, failed attempt and account change: the username, time, IP address, browser and device type.'],
      ['Why', 'To manage enquiries, follow-ups, bookings and payments.'],
      ['Who can see it', 'Marketing users see the leads they added. Administrators see all records.'],
      ['Outside services', 'When AI calling, email or a telephone provider is connected, the details needed for that service are sent to it.'],
      ['Cookies', 'The site uses cookies to keep you signed in and to protect forms. A display preference is saved in your browser.'],
      ['Your choices', 'Ask an administrator to correct or delete your details, or a client’s details.'],
    ],
  },
}

export default function Legal({ doc, onClose, onAgree }) {
  const ref = useRef(null)
  useEffect(() => { if (!ref.current.open) ref.current.showModal() }, [])
  const { title, sections } = DOCS[doc]
  return (
    <dialog ref={ref} className="legal" onClose={onClose} aria-label={title}>
      <h2>{title}</h2>
      <p className="draft">Draft text for review. It is not yet legal advice or a final policy.</p>
      <div className="legal-body">
        {sections.map(([heading, text]) => <section key={heading}><h4>{heading}</h4><p>{text}</p></section>)}
      </div>
      <div className="legal-acts">
        <button type="button" className="btn alt" onClick={onClose}>Close</button>
        <button type="button" onClick={onAgree}>I agree</button>
      </div>
    </dialog>
  )
}
