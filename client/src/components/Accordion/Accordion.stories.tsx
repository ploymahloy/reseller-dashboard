import type { Meta, StoryObj } from '@storybook/react-vite'
import { ThemePanels } from '@/tokens/ThemePanels'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from './Accordion'

const meta = {
  title: 'Components/Accordion',
  component: Accordion,
  parameters: { layout: 'fullscreen' },
  args: {
    children: null,
  },
  decorators: [
    (Story) => (
      <div className="bg-canvas p-6 font-sans text-fg">
        <ThemePanels>
          <div className="max-w-md">
            <Story />
          </div>
        </ThemePanels>
      </div>
    ),
  ],
} satisfies Meta<typeof Accordion>

export default meta
type Story = StoryObj<typeof meta>

const sampleItems = (
  <>
    <AccordionItem value="details">
      <AccordionTrigger>Details</AccordionTrigger>
      <AccordionContent>SKU CAM-104. Used, includes the strap.</AccordionContent>
    </AccordionItem>
    <AccordionItem value="photos">
      <AccordionTrigger>Photos</AccordionTrigger>
      <AccordionContent>One photo on file.</AccordionContent>
    </AccordionItem>
    <AccordionItem value="pricing">
      <AccordionTrigger>Pricing</AccordionTrigger>
      <AccordionContent>Listed at $240.</AccordionContent>
    </AccordionItem>
  </>
)

export const Closed: Story = {
  render: () => (
    <Accordion type="single" defaultValue="">
      {sampleItems}
    </Accordion>
  ),
}

export const Open: Story = {
  render: () => (
    <Accordion type="single" defaultValue="details">
      {sampleItems}
    </Accordion>
  ),
}

export const Multiple: Story = {
  render: () => (
    <Accordion type="multiple" defaultValue={['details', 'pricing']}>
      {sampleItems}
    </Accordion>
  ),
}

export const States: Story = {
  render: () => (
    <Accordion type="single" defaultValue="selected">
      <AccordionItem value="selected">
        <AccordionTrigger>Selected</AccordionTrigger>
        <AccordionContent>Selected panel.</AccordionContent>
      </AccordionItem>
      <AccordionItem value="hover">
        <AccordionTrigger data-state="hover">Hover</AccordionTrigger>
        <AccordionContent>Hover panel.</AccordionContent>
      </AccordionItem>
      <AccordionItem value="focus">
        <AccordionTrigger data-state="focus">Focus</AccordionTrigger>
        <AccordionContent>Focus panel.</AccordionContent>
      </AccordionItem>
      <AccordionItem value="active">
        <AccordionTrigger data-state="active">Active</AccordionTrigger>
        <AccordionContent>Active panel.</AccordionContent>
      </AccordionItem>
    </Accordion>
  ),
}

export const EmptyContent: Story = {
  render: () => (
    <Accordion type="single" defaultValue="empty">
      <AccordionItem value="empty">
        <AccordionTrigger>Inventory</AccordionTrigger>
        <AccordionContent>No items in this acquisition.</AccordionContent>
      </AccordionItem>
    </Accordion>
  ),
}
