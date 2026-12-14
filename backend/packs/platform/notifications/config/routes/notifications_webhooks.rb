# Provider webhooks, outside /api/v1: their contract is the provider's, not ours. Mounted under /api/webhooks.
get "whatsapp", to: "notifications/webhooks/whatsapp#show"
post "whatsapp", to: "notifications/webhooks/whatsapp#create"
