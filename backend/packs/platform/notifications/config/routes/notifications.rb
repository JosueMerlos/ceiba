# A customer's consents hang from the customer's route (branch scope). Mounted by config/routes.rb with
# `draw(:notifications)` under /api/v1.
scope path: "organizations/:organization_id/companies/:company_id/branches/:branch_id/customers/:customer_id" do
  resources :consents, only: %i[index create destroy], controller: "notifications/consents"
end
