# Services are company records; an override belongs to a branch of that company. Mounted by config/routes.rb with
# `draw(:appointments)` under /api/v1. Updates are PATCH only (resources would also draw PUT).
scope path: "organizations/:organization_id/companies/:company_id/appointments" do
  resources :services, only: %i[index show create destroy], controller: "appointments/services"
  patch "services/:id", to: "appointments/services#update"
  post "services/:id/restore", to: "appointments/services#restore"

  get "branches/:branch_id/service_overrides", to: "appointments/service_overrides#index"
  put "branches/:branch_id/services/:service_id/override", to: "appointments/service_overrides#upsert"
  delete "branches/:branch_id/services/:service_id/override", to: "appointments/service_overrides#destroy"

  # The same overrides seen from the company, for the "varies in N branches" label: only the branches the principal can
  # already read, so it is the union of the branch routes above.
  get "service_overrides", to: "appointments/company_service_overrides#index"

  # The business overview of the branches the principal may count in, and of one branch.
  get "summary", to: "appointments/summaries#show"
  get "branches/:branch_id/summary", to: "appointments/summaries#show_in_branch"
end

# Professionals are company records; their branch assignment lives under the branch. The member param is named
# (:professional_id), never :id, so the module coverage suite can build the right record for each route.
scope path: "organizations/:organization_id/companies/:company_id/appointments" do
  resources :professionals, only: %i[index show create destroy], param: :professional_id, controller: "appointments/professionals"
  patch "professionals/:professional_id", to: "appointments/professionals#update"
  post "professionals/:professional_id/restore", to: "appointments/professionals#restore"
  put "professionals/:professional_id/services", to: "appointments/professional_services#update"

  # Absences of a professional seen from the company: the only way to reach those of one with no branch, which the branch
  # routes below answer 404.
  get "professionals/:professional_id/time_offs", to: "appointments/company_time_offs#index"
  delete "professionals/:professional_id/time_offs/:professional_time_off_id", to: "appointments/company_time_offs#destroy"

  # A professional's profile seen from a branch: the route a professional uses to read their own profile.
  get "branches/:branch_id/professionals/:professional_id", to: "appointments/professionals#show_in_branch"
  put "branches/:branch_id/professionals/:professional_id/assignment", to: "appointments/professional_assignments#upsert"
  delete "branches/:branch_id/professionals/:professional_id/assignment", to: "appointments/professional_assignments#destroy"
end

# Resources, weekly hours and absences hang from a BRANCH: the permission is asked there and the owner (an assigned
# professional, the branch's resource) is searched among the branch's. `owner_kind` is a route default (a client cannot send
# it) that tells the shared controllers which owner the URL names. Member params are named, never :id.
scope path: "organizations/:organization_id/companies/:company_id/appointments" do
  put "services/:service_id/resource_requirements", to: "appointments/resource_requirements#update"

  scope path: "branches/:branch_id" do
    get "availability", to: "appointments/availability#show"
    get "appointments", to: "appointments/appointments#index"
    post "appointments", to: "appointments/appointments#create"
    get "appointments/:appointment_id", to: "appointments/appointments#show"
    get "customers/:customer_id/appointments", to: "appointments/customer_appointments#index"
    get "customers/:customer_id/appointment_stats", to: "appointments/customer_appointment_stats#show"
    patch "appointments/:appointment_id", to: "appointments/appointments#update"
    %w[confirm check_in complete no_show cancel reschedule].each do |action|
      post "appointments/:appointment_id/#{action}", to: "appointments/appointment_transitions##{action}"
    end

    get "resources", to: "appointments/resources#index"
    post "resources", to: "appointments/resources#create"
    get "resources/:resource_id", to: "appointments/resources#show"
    patch "resources/:resource_id", to: "appointments/resources#update"
    delete "resources/:resource_id", to: "appointments/resources#destroy"
    post "resources/:resource_id/restore", to: "appointments/resources#restore"

    get "schedule", to: "appointments/schedules#show", defaults: { owner_kind: "branch" }
    put "schedule", to: "appointments/schedules#update", defaults: { owner_kind: "branch" }
    get "professionals/:professional_id/schedule", to: "appointments/schedules#show", defaults: { owner_kind: "professional" }
    put "professionals/:professional_id/schedule", to: "appointments/schedules#update", defaults: { owner_kind: "professional" }
    get "resources/:resource_id/schedule", to: "appointments/schedules#show", defaults: { owner_kind: "resource" }
    put "resources/:resource_id/schedule", to: "appointments/schedules#update", defaults: { owner_kind: "resource" }

    get "professionals/:professional_id/time_offs", to: "appointments/time_offs#index", defaults: { owner_kind: "professional" }
    post "professionals/:professional_id/time_offs", to: "appointments/time_offs#create", defaults: { owner_kind: "professional" }
    delete "professionals/:professional_id/time_offs/:professional_time_off_id", to: "appointments/time_offs#destroy", defaults: { owner_kind: "professional" }
    get "resources/:resource_id/time_offs", to: "appointments/time_offs#index", defaults: { owner_kind: "resource" }
    post "resources/:resource_id/time_offs", to: "appointments/time_offs#create", defaults: { owner_kind: "resource" }
    delete "resources/:resource_id/time_offs/:resource_time_off_id", to: "appointments/time_offs#destroy", defaults: { owner_kind: "resource" }
  end
end
