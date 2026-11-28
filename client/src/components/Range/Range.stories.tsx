import { useState, type ComponentProps } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { ThemePanels } from '@/tokens/ThemePanels'
import { Range, type RangeValue } from './Range'

const dollars = (amount: number) =>
  amount.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

const meta = {
  title: 'Components/Range',
  component: Range,
  parameters: { layout: 'fullscreen' },
  args: {
    label: 'Purchase price',
    min: 0,
    max: 500,
    step: 5,
    value: [80, 240],
    onChange: () => {},
    formatValue: dollars,
  },
  decorators: [
    (Story) => (
      <div className="bg-canvas p-6 font-sans text-fg">
        <ThemePanels>
          <div className="max-w-sm">
            <Story />
          </div>
        </ThemePanels>
      </div>
    ),
  ],
} satisfies Meta<typeof Range>

export default meta
type Story = StoryObj<typeof meta>

const PriceRange = ({
  value: initial = [80, 240],
  label = 'Purchase price',
  min = 0,
  max = 500,
  step = 5,
  formatValue = dollars,
  ...props
}: Partial<Omit<ComponentProps<typeof Range>, 'onChange'>> & { value?: RangeValue }) => {
  const [value, setValue] = useState<RangeValue>(initial)

  return (
    <Range
      {...props}
      label={label}
      min={min}
      max={max}
      step={step}
      formatValue={formatValue}
      value={value}
      onChange={setValue}
    />
  )
}

export const Default: Story = {
  render: () => <PriceRange hint="What you paid for the item." />,
}

export const Focus: Story = {
  render: () => <PriceRange data-state="focus" />,
}

export const Error: Story = {
  render: () => <PriceRange error="Enter a purchase price inside the allowed bounds." />,
}

export const Required: Story = {
  render: () => <PriceRange hint="What you paid for the item." required />,
}

export const Disabled: Story = {
  render: () => <PriceRange disabled />,
}
