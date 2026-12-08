import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { posted, renderPage } from '../test/page'
import { fakeServer } from '../test/server'
import { LeadAdd, LeadList, LeadUpload, Pipeline } from './Leads'

const lead = (id, name, extra) => ({
  id, name, phone: `98765000${id}0`, stage: 'new', stage_label: 'New', project: '', unit: '', added_by: 'asha',
  created_at: '2026-01-10T10:00:00+05:30', needs_human: false, human_reason: '', site_visit_at: null, next_followup: null, ...extra,
})
const options = { stages: [['new', 'New']], projects: [[5, 'Wow Heights']] }
const column = (leads) => ({ key: 'new', label: 'New', n: leads.length, leads })

describe('Lead list', () => {
  const server = (leads) => fakeServer({ options, pipeline: { columns: [column(leads)] }, leads: { count: leads.length, leads } })

  it('shows "Added by" to an admin only', async () => {
    server([lead(1, 'Rahul Patil')])
    renderPage(<LeadList />, { role: 'marketing' })
    expect(await screen.findByRole('link', { name: 'Rahul Patil' })).toHaveAttribute('href', '/leads/1')
    expect(screen.queryByRole('columnheader', { name: 'Added by' })).not.toBeInTheDocument()
  })

  it('sends the search text to the server', async () => {
    const fetch = server([])
    renderPage(<LeadList />)
    expect(await screen.findByText('No leads found')).toBeInTheDocument()
    await userEvent.type(screen.getByPlaceholderText('Search name or number'), 'priya{Enter}')
    await waitFor(() => expect(fetch.mock.calls.map(([url]) => url)).toContain('/api/leads?q=priya'))
  })
})

describe('Add lead', () => {
  const fill = async () => {
    await userEvent.type(screen.getByLabelText('Name *'), 'Priya')
    await userEvent.type(screen.getByLabelText('Phone *'), '9876543210')
    await userEvent.click(screen.getByRole('button', { name: 'Save lead' }))
  }

  it('saves and clears the form', async () => {
    const fetch = fakeServer({ options, leads: { id: 7, name: 'Priya' } })
    renderPage(<LeadAdd />)
    await fill()
    expect(await screen.findByRole('link', { name: /Open lead/ })).toHaveAttribute('href', '/leads/7')
    expect(posted(fetch, 'leads')[0]).toMatchObject({ name: 'Priya', phone: '9876543210' })
    expect(screen.getByLabelText('Name *')).toHaveValue('')
  })

  it('keeps what was typed and shows why the server refused', async () => {
    fakeServer({ options, leads: [400, { error: 'Please correct.', errors: { phone: ['Already added by ravi.'] } }] })
    renderPage(<LeadAdd />)
    await fill()
    expect(await screen.findByText('Already added by ravi.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Name \*/)).toHaveValue('Priya')
  })
})

describe('CSV upload', () => {
  it('previews the file, uploads it and reports the result', async () => {
    const fetch = fakeServer({ 'leads/upload': { added: 2, dupes: 1, bad: 0 } })
    const { container } = renderPage(<LeadUpload />)
    const button = screen.getByRole('button', { name: 'Upload leads' })
    expect(button).toBeDisabled()

    const file = new File(['name,phone\nRahul,9876543210'], 'leads.csv', { type: 'text/csv' })
    await userEvent.upload(container.querySelector('input[type=file]'), file)
    expect(await screen.findByRole('cell', { name: 'Rahul' })).toBeInTheDocument()

    expect(button).toBeEnabled()
    // jsdom treats a required file input as empty even with a file chosen, so submit the form itself
    fireEvent.submit(button.closest('form'))
    expect(await screen.findByText('Upload finished')).toBeInTheDocument()
    expect(posted(fetch, 'leads/upload')).toHaveLength(1)
  })
})

describe('Pipeline board', () => {
  it('filters cards by name and by "needs human"', async () => {
    fakeServer({ pipeline: { columns: [column([lead(1, 'Rahul Patil'), lead(2, 'Priya Sharma', { needs_human: true })])] } })
    renderPage(<Pipeline />)
    const box = await screen.findByLabelText('Filter cards')

    await userEvent.type(box, 'rahul')
    expect(screen.getByText('Rahul Patil')).toBeInTheDocument()
    expect(screen.queryByText('Priya Sharma')).not.toBeInTheDocument()

    await userEvent.clear(box)
    await userEvent.click(screen.getByRole('button', { name: 'Needs human only' }))
    expect(screen.getByText('Priya Sharma')).toBeInTheDocument()
    expect(screen.queryByText('Rahul Patil')).not.toBeInTheDocument()
  })
})
