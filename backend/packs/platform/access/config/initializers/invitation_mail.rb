# The invitation mail leaves after the commit that asked for it.
Rails.application.config.to_prepare do
  Events.subscribe("platform.invitation_requested.v1", as: "access.invitation_mail", queue: "notifications") do |event|
    Access::Invitations::Delivery.call(event)
  end
end
