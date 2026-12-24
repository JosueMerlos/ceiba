FactoryBot.define do
  factory :invitation, class: "Access::Invitation" do
    transient { role_key { "org_admin" } }

    organization { ActsAsTenant.current_tenant }
    sequence(:email) { |n| "invitado#{n}@ceiba.test" }
    full_name { "Persona Invitada" }
    role { Access::Role.find_by!(key: role_key) }
    invited_by_type { "user" }
    invited_by_id { SecureRandom.uuid_v7 }
    token_digest { SecureRandom.hex(32) }
    expires_at { 7.days.from_now }
  end
end
