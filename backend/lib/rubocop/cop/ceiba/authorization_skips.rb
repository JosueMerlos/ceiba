# frozen_string_literal: true

require "rubocop"

module RuboCop
  module Cop
    module Ceiba
      # The ONLY way not to authorize an action is `skip_authorization!(reason:, only:)` (Access::Authorization): it
      # records the reason and shows up in the allowlist that authorization_spec watches. This cop forbids any other path
      # in controllers: `skip_after_action :verify_authorized` (or `verify_policy_scoped` / `verify_collection_scoped`),
      # `skip_callback` on them, redefining them, and Pundit's `skip_authorization` / `skip_policy_scope`.
      class AuthorizationSkips < Base
        MSG = "No te saltes la autorización por tu cuenta: usa `skip_authorization!(reason:, only:)` (queda en la allowlist revisada)."

        # Pundit's verifications, and the filters that authenticate the operator's controllers (their only opt-out is
        # platform_auth_endpoint!, which the route spec keeps an exact list of).
        VERIFICATIONS = %i[
          verify_authorized verify_policy_scoped verify_collection_scoped
          verify_platform_origin authenticate_staff verify_platform_csrf
        ].freeze
        SKIP_CALLBACKS = %i[skip_after_action skip_before_action skip_around_action skip_callback].freeze
        PUNDIT_SKIPS = %i[skip_authorization skip_policy_scope].freeze

        REDEFINERS = %i[define_method alias_method undef_method remove_method instance_variable_set].freeze
        PUNDIT_MARKS = /\A@_pundit_/

        RESTRICT_ON_SEND = (SKIP_CALLBACKS + PUNDIT_SKIPS + REDEFINERS).freeze

        def on_send(node)
          if PUNDIT_SKIPS.include?(node.method_name)
            add_offense(node)
          elsif REDEFINERS.include?(node.method_name)
            add_offense(node) if redefines_verification?(node)
          elsif node.each_descendant(:sym).any? { |sym| VERIFICATIONS.include?(sym.value) }
            add_offense(node)
          end
        end

        # @_pundit_policy_authorized = true (Pundit's mark, written by hand)
        def on_ivasgn(node)
          add_offense(node) if PUNDIT_MARKS.match?(node.name.to_s)
        end

        def on_def(node)
          add_offense(node.loc.name) if VERIFICATIONS.include?(node.method_name)
        end

        private

        def redefines_verification?(node)
          node.each_descendant(:sym).any? { |sym| VERIFICATIONS.include?(sym.value) || PUNDIT_MARKS.match?(sym.value.to_s) }
        end
      end
    end
  end
end
