FactoryBot.define do
  factory :platform_staff, class: "Backoffice::Staff" do
    sequence(:email) { |n| "staff#{n}@ceiba.test" }
    full_name { "Operador de Prueba" }
    password { "una-clave-bien-larga" }
    active { true }
  end
end
