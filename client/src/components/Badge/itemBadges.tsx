import {
  ItemConditionLabel,
  ItemStatusLabel,
  type ItemCondition,
  type ItemStatus,
} from '@server/item/item.schema'

import { Badge, type BadgeVariant } from './Badge'

export const itemStatusVariant: Record<ItemStatus, BadgeVariant> = {
  purchased: 'neutral',
  inspecting: 'info',
  prep_required: 'warning',
  ready_to_list: 'warning',
  listed: 'teal',
  sold: 'success',
  shipped: 'violet',
  completed: 'info',
  returned: 'error',
  unlisted: 'warning',
  scrapped: 'error'
}

export const itemConditionVariant: Record<ItemCondition, BadgeVariant> = {
  new: 'success',
  like_new: 'info',
  refurbished: 'orange',
  used_good: 'teal',
  used_fair: 'warning',
  salvage: 'error'
}

export const ItemStatusBadge = ({ status }: { status: ItemStatus }) => (
  <Badge variant={itemStatusVariant[status]} dot>
    {ItemStatusLabel[status]}
  </Badge>
)

export const ItemConditionBadge = ({ condition }: { condition: ItemCondition }) => (
  <Badge variant={itemConditionVariant[condition]}>
    {ItemConditionLabel[condition]}
  </Badge>
)
