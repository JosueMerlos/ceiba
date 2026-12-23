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
