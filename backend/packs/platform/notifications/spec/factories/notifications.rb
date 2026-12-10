FactoryBot.define do
  # Used INSIDE a tenant. The customer is a transient: company_id and organization always come from it.
  factory :customer_consent, class: "Notifications::CustomerConsent" do
    transient { customer { association(:customer, strategy: :create) } }

    customer_id { customer.id }
    company_id { customer.company_id }
    organization { customer.organization }
    purpose { "appointment_reminders" }
    channel { "whatsapp" }
    source { "staff_entry" }
    notice_version { "draft-1" }
    granted_at { Time.current }
  end

  factory :notification_template, class: "Notifications::Template" do
    transient { company { association(:company, strategy: :create) } }

    company_id { company.id }
    organization { company.organization }
    key { "appointment_confirmation" }
    channel { "email" }
    content { { "subject" => "Asunto", "title" => "Título", "intro" => "Hola", "footer_reason" => "Motivo" } }
  end

  factory :delivery, class: "Notifications::Delivery" do
    transient { customer { association(:customer, strategy: :create) } }

    customer_id { customer.id }
    company_id { customer.company_id }
    organization { customer.organization }
    template_key { "appointment_confirmation" }
    channel { "email" }
    purpose { "appointment_confirmation" }
    status { "sent" }
    sequence(:idempotency_key) { |n| "spec:#{n}" }
  end
end
