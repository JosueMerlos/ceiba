FactoryBot.define do
  factory :platform_staff, class: "Backoffice::Staff" do
    sequence(:email) { |n| "staff#{n}@ceiba.test" }
    full_name { "Operador de Prueba" }
    password { "una-clave-bien-larga" }
    active { true }

    trait :enrolled do
      totp_secret { "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP" }
      totp_enabled_at { 1.day.ago }
    end
  end
end
