module Notifications
  # What deliver answers per channel: the delivery's id, its channel and its status at the time of the call.
  DeliveryResult = Data.define(:id, :channel, :status)
end
