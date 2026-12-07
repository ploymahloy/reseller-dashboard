import type { Meta, StoryObj } from '@storybook/react-vite'
import { ThemePanels } from '@/tokens/ThemePanels'
import { Badge, type BadgeVariant } from './Badge'
import { ItemConditionBadge, ItemStatusBadge } from './itemBadges'
import { ItemCondition, ItemStatus } from '@server/item/item.schema'

const badgeVariants = [
  'neutral',
  'brand',
  'success',
  'warning',
  'error',
  'info',
  'violet',
  'orange',
  'teal'
] as const satisfies readonly BadgeVariant[]

const labels = {
  neutral: 'Purchased',
  brand: 'Ready to List',
  success: 'Listed',
  warning: 'Prep Required',
  error: 'Returned',
  info: 'Inspecting',
  violet: 'Shipped',
  orange: 'Unlisted',
  teal: 'Sold'
} as const

const meta = {
  title: 'Components/Badge',
  component: Badge,
  parameters: { layout: 'fullscreen' },
  args: {
    children: 'Listed',
    variant: 'success',
  },
  decorators: [
    (Story) => (
      <div className="bg-canvas p-6 font-sans text-fg">
        <ThemePanels>
          <Story />
        </ThemePanels>
      </div>
    ),
  ],
} satisfies Meta<typeof Badge>

export default meta
type Story = StoryObj<typeof meta>

export const Status: Story = {
  render: () => (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {badgeVariants.map((variant) => (
          <Badge key={variant} variant={variant}>
            {labels[variant]}
          </Badge>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {badgeVariants.map((variant) => (
          <Badge key={variant} variant={variant} dot>
            {labels[variant]}
          </Badge>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {ItemStatus.options.map((status) => (
          <ItemStatusBadge key={status} status={status} />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {ItemCondition.options.map((condition) => (
          <ItemConditionBadge key={condition} condition={condition} />
        ))}
      </div>
      <p className="flex items-center gap-2 text-body">
        Polaroid camera
        <Badge variant="success" dot>
          Listed
        </Badge>
      </p>
    </div>
  ),
}
