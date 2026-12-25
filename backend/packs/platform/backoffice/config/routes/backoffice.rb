# Backoffice pack routes, mounted by config/routes.rb with `draw(:backoffice)` under /api/v1/platform, on the back-office
# host only.
scope path: "auth" do
  post "login", to: "backoffice/sessions#create"
  get "session", to: "backoffice/sessions#show"
  delete "logout", to: "backoffice/sessions#destroy"
  post "mfa", to: "backoffice/mfa#create"
  post "mfa/enrollment", to: "backoffice/mfa_enrollments#create"
  post "mfa/enrollment/confirmation", to: "backoffice/mfa_enrollments#confirm"
end

get "metrics", to: "backoffice/metrics#index"
get "organizations/:organization_id/metrics", to: "backoffice/metrics#show"
get "slug_availability", to: "backoffice/slug_availabilities#show"
get "organizations", to: "backoffice/organizations#index"
post "organizations", to: "backoffice/organizations#create"
get "organizations/:id", to: "backoffice/organizations#show"
scope path: "organizations/:organization_id" do
  put "companies/:company_id/modules/:key", to: "backoffice/organization_modules#update"
  put "no_show_baseline", to: "backoffice/no_show_baselines#update"
  delete "no_show_baseline", to: "backoffice/no_show_baselines#destroy"
  post "suspension", to: "backoffice/suspensions#create"
  delete "suspension", to: "backoffice/suspensions#destroy"
  post "owner_invitation/resend", to: "backoffice/owner_invitations#resend"
  delete "owner_invitation", to: "backoffice/owner_invitations#destroy"
end

get "organizations/:organization_id/support_grants", to: "backoffice/support_grants#index"
post "organizations/:organization_id/support_grants", to: "backoffice/support_grants#create"
delete "support_grants/:id", to: "backoffice/support_grants#destroy"
post "support_grants/:id/handoff", to: "backoffice/support_grants#handoff"
