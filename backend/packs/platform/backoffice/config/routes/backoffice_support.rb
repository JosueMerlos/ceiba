# Support mode, on the panel's host.
post "support/session", to: "backoffice/support_sessions#create"
get "support/session", to: "backoffice/support_sessions#show"
delete "support/session", to: "backoffice/support_sessions#destroy"
post "support/customers/:customer_id/contact", to: "backoffice/support_contacts#create"
